// Reads trading calls out of Telegram text: entry, targets, stop and leverage, in English or Russian.
export type Side = 'long' | 'short'

export type Signal = {
  /** Coin ticker without the quote, e.g. BTC. */
  coin: string
  side: Side
  /** Entry zone, low to high; null means "at market". */
  entry: { low: number; high: number } | null
  targets: number[]
  stop: number | null
  leverage: number | null
}

const NUMBER = String.raw`\$?\s*(\d[\d.,]*\s?k?)(?![\d%xх])`
const SIDE = { long: /\b(long|buy)\b|лонг|покупа|покупк/i, short: /\b(short|sell)\b|шорт|прода[её]|продаж/i }
const PAIR = /(?:[#$]\s?)?\b([A-Z0-9]{2,12}?)\s?[/\-_]?\s?(?:USDT|USDC|USD|PERP)\b/i
const TAGGED = /[#$]([A-Z][A-Z0-9]{1,9})\b/i
const KNOWN_COINS = /\b(BTC|ETH|SOL|BNB|XRP|TON|DOGE|ADA|AVAX|LINK|DOT|LTC|TRX|NEAR|SUI|APT|ARB|OP|PEPE|SHIB)\b/i
const ENTRY = /(?:entry|entries|enter|вход|точка входа|buy zone|sell zone|зона входа|\b(?:buy|sell|long|short)\b(?:\s+(?:at|from|above|below))?|лонг от|шорт от|@)/i
const TARGET = /(?:take[\s-]?profits?|targets?|\btps?(?![a-z])|тейк(?:и|[\s-]?профит)?|цел[ьи]|тп(?=[\s\d:]))/i
const STOP = /(?:stop[\s-]?loss|\bstop\b|\bsl\b|стоп(?:[\s-]?лосс)?|сл(?=[\s:]))/i
const LEVERAGE = /(?:leverage|плечо|lev)\D{0,12}(\d{1,3})|(?:^|[^\d.])(\d{1,3})\s?[xх](?![a-zа-я])|[^a-zа-я][xх]\s?(\d{1,3})\b/i
/** "TP1 65000 hit", "тейк взят": a channel praising an old call, not making a new one. */
const RESULT = /✅|\b(?:hit|reached|achieved|done|closed|smashed)\b|взят|достигнут|закрыт|сработал|\+\s?\d+(?:[.,]\d+)?\s?%/i
const MAX_LEVERAGE = 200
/** A target or stop further than this multiple from the entry is a misread number, not a price. */
const MAX_DISTANCE = 10

/** "64,200", "0.0234", "64.2k" and "1 234,5"-style commas to a number. */
export function parsePrice(raw: string): number | null {
  const text = raw.toLowerCase().replace(/[\s$]/g, '')
  const isThousands = text.endsWith('k')
  const digits = text.replace(/k$/, '').replace(/[.,]+$/, '')
  const plain = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(digits) ? digits.replace(/,/g, '') : digits.replace(',', '.')
  const value = Number(plain) * (isThousands ? 1000 : 1)
  return Number.isFinite(value) && value > 0 ? value : null
}

function pricesIn(text: string): number[] {
  // "TP1: 65000", "1) 65000" and "Target 2 - 66000" number the target, they do not price it.
  const clean = text.replace(/(^|\s)\d{1,2}\s?[):.]\s+/g, '$1 ').replace(/\b(\d{1,3})\s?[xх]\b/gi, ' ')
  return [...clean.matchAll(new RegExp(NUMBER, 'gi'))].flatMap((m) => parsePrice(m[1]) ?? [])
}

const KEYS = [['entry', ENTRY], ['target', TARGET], ['stop', STOP]] as const
type Key = (typeof KEYS)[number][0]
/** "TP1:", "Target 2 - " and "TP 3 66000": the number of the target, which is not its price. */
const TARGET_INDEX = /^(?:\d{1,2}(?![\d.,k])|[ \t]+#?(?:10|[1-9])(?=[ \t]*[:)\-–=]|[ \t]+\$?\d))/

/** Splits the text at the words for entry, target and stop, so each price lands under its own word. */
function sections(text: string): Record<Key, number[]> {
  const marks = KEYS.flatMap(([key, word]) => [...text.matchAll(new RegExp(word.source, 'gi'))]
    .map((m) => ({ key, from: m.index, to: m.index + m[0].length }))).sort((a, b) => a.from - b.from || b.to - a.to)
  const found: Record<Key, number[]> = { entry: [], target: [], stop: [] }
  marks.forEach((mark, i) => {
    const end = marks.slice(i + 1).find((m) => m.from >= mark.to)?.from ?? text.length
    const body = text.slice(mark.to, end)
    found[mark.key].push(...pricesIn(mark.key === 'target' ? body.replace(TARGET_INDEX, ' ') : body))
  })
  return found
}

function coinIn(text: string): string | null {
  const coin = (PAIR.exec(text)?.[1] ?? TAGGED.exec(text)?.[1] ?? KNOWN_COINS.exec(text)?.[1])?.toUpperCase()
  return coin && /[A-Z]/.test(coin) ? coin : null
}

function leverageIn(text: string): number | null {
  const m = LEVERAGE.exec(text)
  const value = m ? Number(m[1] ?? m[2] ?? m[3]) : NaN
  return value >= 1 && value <= MAX_LEVERAGE ? value : null
}

/** The call in one message, or null when the message is not a call (news, results, adverts). */
export function parseSignal(text: string): Signal | null {
  const coin = coinIn(text)
  const { entry, target, stop } = sections(text)
  if (!coin || !target.length) return null
  if (!entry.length && !stop.length && RESULT.test(text)) return null
  const isLong = SIDE.long.test(text)
  const isShort = SIDE.short.test(text)
  const reference = entry[0] ?? stop[0]
  if (isLong === isShort && reference === undefined) return null
  const side: Side = isLong !== isShort ? (isLong ? 'long' : 'short') : target[0] > reference ? 'long' : 'short'
  const zone = entry.slice(0, 2)
  const base = zone[0] ?? target[0]
  const isSane = (p: number) => p < base * MAX_DISTANCE && p > base / MAX_DISTANCE
  const isAhead = (p: number) => !zone.length || (side === 'long' ? p > Math.max(...zone) : p < Math.min(...zone))
  const targets = target.filter((p) => isSane(p) && isAhead(p)).sort((a, b) => (side === 'long' ? a - b : b - a))
  if (!targets.length) return null
  const stopPrice = stop.find((p) => isSane(p) && (side === 'long' ? p < targets[0] : p > targets[0])) ?? null
  return {
    coin, side, targets, stop: stopPrice, leverage: leverageIn(text),
    entry: zone.length ? { low: Math.min(...zone), high: Math.max(...zone) } : null,
  }
}

/** "94% win rate", "точность 92%": what the channel says about itself, the highest one it names. */
export function claimedRate(texts: readonly string[]): number | null {
  const near = /(\d{2,3}(?:[.,]\d+)?)\s?%[^\n%]{0,24}(?:win\s?-?rate|accura|success|точност|винрейт|успешн|проходимост)|(?:win\s?-?rate|accuracy|точность|винрейт|проходимость)[^\n%\d]{0,16}(\d{2,3}(?:[.,]\d+)?)\s?%/gi
  const rates = texts.flatMap((t) => [...t.matchAll(near)].map((m) => Number((m[1] ?? m[2]).replace(',', '.')) / 100)).filter((r) => r > 0 && r <= 1)
  return rates.length ? Math.max(...rates) : null
}
