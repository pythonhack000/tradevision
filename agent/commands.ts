import type { Timeframe } from '../types'
import type { ManualKind } from '../portfolio/data/types'
import { isDoodle, type DoodleName } from '../utils/chalk'

/** Chart overlays the agent can toggle. Keys match ChartIndicatorSettings plus the line indicators. */
export const AGENT_INDICATORS = ['SMA', 'EMA', 'RSI', 'VWAP', 'BOLLINGER', 'VOLUMEPROFILE'] as const
export type AgentIndicator = (typeof AGENT_INDICATORS)[number]

export const AGENT_TIMEFRAMES: readonly Timeframe[] = ['1m', '5m', '15m', '1H', '4H', '1D']

const MANUAL_KINDS: readonly ManualKind[] = ['stocks', 'forex', 'cash', 'other', 'vehicle', 'business', 'debt']

/** A place on the chart: bars from the last candle (negative is the past) and a price. */
export type BarPoint = { bars: number; price: number }
/** Figures the site measures itself, from the candles. */
export type FigureName = 'FIGURE' | 'TREND' | 'FIB' | 'STRUCTURE'
export const SITE_PLACES = ['CHART', 'CAPITAL', 'NEWS', 'SETTINGS', 'JOURNAL', 'ALERTS', 'SEARCH', 'REPLAY', 'CHAT'] as const
export type SitePlace = (typeof SITE_PLACES)[number]
/** What [SET:key:value] may change, with every value it takes. */
export const SITE_SETTINGS = {
  LANG: ['RU', 'EN'],
  VOICE: ['SAVAGE', 'CLEAN'],
  SOUND: ['ON', 'OFF'],
  PRIVACY: ['ON', 'OFF'],
  ACCENT: ['SUNSET', 'GROVE', 'VIOLET', 'GOLD'],
  CHART: ['CANDLES', 'LINE', 'AREA'],
  CCY: ['USD', 'TJS'],
} as const
export type SiteSetting = keyof typeof SITE_SETTINGS
export const ERASE_TARGETS = ['LEVEL', 'ZONE', 'LINE', 'PATH', 'CIRCLE', 'NOTE', 'FIGURE', 'FIB', 'TRADE', 'DOODLE', 'LAST', 'ALL'] as const
export type EraseTarget = (typeof ERASE_TARGETS)[number]

export type AgentCommand =
  | { type: 'HORIZONTAL'; value: number; label?: string }
  | { type: 'ZONE'; priceTop: number; priceBottom: number; zoneType: 'SUPPLY' | 'DEMAND'; label?: string }
  | { type: 'TRENDLINE'; startPrice: number; endPrice: number; label?: string }
  | { type: 'PATH'; prices: number[]; label?: string }
  | { type: 'CIRCLE'; price: number; label?: string }
  | { type: 'SIGNAL'; side: 'long' | 'short'; entry: number; stopLoss: number; takeProfit: number }
  | { type: 'ALERT'; condition: 'above' | 'below'; price: number; note?: string }
  | { type: 'ALERT_REMOVE'; price: number | 'ALL' }
  | { type: 'NOTE'; text: string }
  | { type: 'SYMBOL'; symbol: string }
  | { type: 'TIMEFRAME'; timeframe: Timeframe }
  | { type: 'INDICATOR'; indicator: AgentIndicator; enabled: boolean }
  | { type: 'FIGURE'; figure: FigureName; label?: string }
  | { type: 'CALLOUT'; bars: number; label: string }
  | { type: 'TRADE'; side: 'long' | 'short' }
  | { type: 'LINE'; points: BarPoint[]; hasArrow: boolean; label?: string }
  | { type: 'TEXT'; at: BarPoint; label: string }
  | { type: 'DOODLE'; name: DoodleName; at?: BarPoint }
  | { type: 'CLEAR_AI'; isKeepingMine?: boolean }
  | { type: 'ERASE'; what: EraseTarget }
  | { type: 'MOVE'; from: number; to: number }
  | { type: 'GO'; place: SitePlace }
  | { type: 'SET'; key: SiteSetting; value: string }
  | { type: 'SHOT' }
  | { type: 'WALLET_ADD'; address: string; name?: string }
  | { type: 'WALLET_REFRESH' }
  | { type: 'ASSET_SET'; name: string; value: number }
  | { type: 'ASSET_CRYPTO'; symbol: string; qty: number }
  | { type: 'ASSET_ADD'; kind: ManualKind; name: string; value: number; ccy: 'USD' | 'TJS' | 'EUR' | 'RUB' }
  | { type: 'ASSET_REMOVE'; name: string }

/** Every command is one bracketed tag: [WORD:arg:arg]. Text args cannot contain "]". */
const TAG = /\[(DRAW|SIGNAL|ALERT|NOTE|SYMBOL|TF|IND|CLEAR|ASSET|ERASE|MOVE|GO|SET|SHOT|WALLET):([^\]\n]{1,400})\]/g

function num(raw: string | undefined): number | null {
  if (raw === undefined) return null
  const n = Number(raw.replace(/[\s,_$]/g, ''))
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Longest label the AI may write on the chart; longer ones are cut. */
export const DRAW_LABEL_MAX = 60
const MAX_PATH_POINTS = 6

/** Text after the numeric arguments, rejoined; it may itself contain colons. */
function labelFrom(rest: string[]): { label?: string } {
  const label = rest.join(':').trim().slice(0, DRAW_LABEL_MAX)
  return label ? { label } : {}
}

const MAX_LINE_POINTS = 8
const MAX_BARS_BACK = 400
const MAX_BARS_AHEAD = 30

function barNumber(raw: string | undefined): number | null {
  if (!raw || !/^\s*[+-]?\d{1,3}\s*$/.test(raw)) return null
  const n = Number(raw)
  return n >= -MAX_BARS_BACK && n <= MAX_BARS_AHEAD ? n : null
}

/** "-40@1480": forty bars ago at 1480. */
function barPoint(raw: string | undefined): BarPoint | null {
  const [bars, price] = (raw ?? '').split('@')
  const b = barNumber(bars)
  const p = num(price)
  return b === null || p === null ? null : { bars: b, price: p }
}

/** Names a model may use for the figure the site measures itself. */
const FIGURE_NAMES: Readonly<Record<string, FigureName>> = {
  FIGURE: 'FIGURE', TRIANGLE: 'FIGURE', CHANNEL: 'FIGURE', WEDGE: 'FIGURE', FLAG: 'FIGURE', PATTERN: 'FIGURE',
  TREND: 'TREND', FIB: 'FIB', FIBONACCI: 'FIB', STRUCTURE: 'STRUCTURE', SWINGS: 'STRUCTURE',
}

/** The free-hand shapes: notes, own lines, pictures, measured figures. */
function parseFreeDraw(shape: string, rest: string[]): AgentCommand | null {
  const figure = FIGURE_NAMES[shape]
  if (figure) return { type: 'FIGURE', figure, ...labelFrom(rest) }
  if (shape === 'NOTE') {
    const bars = barNumber(rest[0])
    const { label } = labelFrom(rest.slice(1))
    return bars !== null && bars <= 0 && label ? { type: 'CALLOUT', bars, label } : null
  }
  if (shape === 'TRADE') {
    const side = rest[0]?.trim().toLowerCase()
    return side === 'long' || side === 'short' ? { type: 'TRADE', side } : null
  }
  if (shape === 'LINE' || shape === 'ARROW') {
    const points = rest.map(barPoint).filter((p): p is BarPoint => p !== null).slice(0, MAX_LINE_POINTS)
    if (points.length < 2) return null
    return { type: 'LINE', points, hasArrow: shape === 'ARROW', ...labelFrom(rest.slice(points.length)) }
  }
  if (shape === 'TEXT') {
    const at = barPoint(rest[0])
    const { label } = labelFrom(rest.slice(1))
    return at && label ? { type: 'TEXT', at, label } : null
  }
  if (shape === 'DOODLE') {
    const name = rest[0]?.trim().toLowerCase() ?? ''
    const at = barPoint(rest[1])
    return isDoodle(name) ? { type: 'DOODLE', name, ...(at ? { at } : {}) } : null
  }
  return null
}

function parseSite(word: string, args: string[]): AgentCommand | null {
  const first = args[0]?.toUpperCase() ?? ''
  if (word === 'GO') {
    const place = SITE_PLACES.find((p) => p === first)
    return place ? { type: 'GO', place } : null
  }
  if (word === 'SET') {
    const value = args[1]?.toUpperCase() ?? ''
    if (!Object.hasOwn(SITE_SETTINGS, first)) return null
    const key = first as SiteSetting
    return (SITE_SETTINGS[key] as readonly string[]).includes(value) ? { type: 'SET', key, value } : null
  }
  if (word === 'ERASE') {
    const what = ERASE_TARGETS.find((t) => t === first)
    return what ? { type: 'ERASE', what } : null
  }
  if (word === 'MOVE') {
    const from = num(args[args.length - 2])
    const to = num(args[args.length - 1])
    return from && to ? { type: 'MOVE', from, to } : null
  }
  if (word === 'WALLET') {
    if (first === 'REFRESH') return { type: 'WALLET_REFRESH' }
    const address = args[1]?.trim()
    const name = args.slice(2).join(':').trim()
    return first === 'ADD' && address ? { type: 'WALLET_ADD', address, ...(name ? { name } : {}) } : null
  }
  return word === 'SHOT' ? { type: 'SHOT' } : null
}

function parseDraw(args: string[]): AgentCommand | null {
  const [shapeRaw, ...rest] = args
  const shape = shapeRaw.trim().toUpperCase()
  const [a, b, c] = rest.map((x) => x.trim())
  if (shape === 'HORIZONTAL') {
    const value = num(a)
    return value ? { type: 'HORIZONTAL', value, ...labelFrom(rest.slice(1)) } : null
  }
  if (shape === 'ZONE') {
    const x = num(a)
    const y = num(b)
    const zoneType = c?.toUpperCase()
    if (!x || !y || (zoneType !== 'SUPPLY' && zoneType !== 'DEMAND')) return null
    return { type: 'ZONE', priceTop: Math.max(x, y), priceBottom: Math.min(x, y), zoneType, ...labelFrom(rest.slice(3)) }
  }
  if (shape === 'TRENDLINE') {
    const startPrice = num(a)
    const endPrice = num(b)
    return startPrice && endPrice ? { type: 'TRENDLINE', startPrice, endPrice, ...labelFrom(rest.slice(2)) } : null
  }
  if (shape === 'PATH') {
    // Prices first, then an optional label: the first argument that is not a price starts the label.
    const firstText = rest.findIndex((x) => num(x) === null)
    const priceArgs = firstText === -1 ? rest : rest.slice(0, firstText)
    const prices = priceArgs.map((x) => num(x)).filter((n): n is number => n !== null).slice(0, MAX_PATH_POINTS)
    if (prices.length < 2) return null
    return { type: 'PATH', prices, ...labelFrom(firstText === -1 ? [] : rest.slice(firstText)) }
  }
  if (shape === 'CIRCLE') {
    const price = num(a)
    return price ? { type: 'CIRCLE', price, ...labelFrom(rest.slice(1)) } : null
  }
  return parseFreeDraw(shape, rest)
}

function parseSignal(args: string[]): AgentCommand | null {
  const [sideRaw, e, s, t] = args
  const side = sideRaw?.toUpperCase() === 'LONG' ? 'long' : sideRaw?.toUpperCase() === 'SHORT' ? 'short' : null
  const entry = num(e)
  const stopLoss = num(s)
  const takeProfit = num(t)
  if (!side || !entry || !stopLoss || !takeProfit) return null
  const isCoherent = side === 'long' ? stopLoss < entry && takeProfit > entry : stopLoss > entry && takeProfit < entry
  return isCoherent ? { type: 'SIGNAL', side, entry, stopLoss, takeProfit } : null
}

/** Longest alert reason kept; it has to fit a phone notification. */
export const ALERT_NOTE_MAX = 200

function parseAlert(args: string[]): AgentCommand | null {
  const [mode, value, ...rest] = args.map((a, i) => (i < 2 ? a.trim() : a))
  const note = rest.join(':').trim().slice(0, ALERT_NOTE_MAX) || undefined
  const upper = mode?.toUpperCase()
  if (upper === 'REMOVE') {
    if (value?.toUpperCase() === 'ALL') return { type: 'ALERT_REMOVE', price: 'ALL' }
    const price = num(value)
    return price ? { type: 'ALERT_REMOVE', price } : null
  }
  const price = num(value)
  if (!price) return null
  if (upper === 'ABOVE') return { type: 'ALERT', condition: 'above', price, ...(note ? { note } : {}) }
  if (upper === 'BELOW') return { type: 'ALERT', condition: 'below', price, ...(note ? { note } : {}) }
  return null
}

function parseAsset(args: string[]): AgentCommand | null {
  const [mode, ...rest] = args
  const upper = mode?.toUpperCase()
  if (upper === 'CRYPTO') {
    const symbol = rest[0]?.trim().toUpperCase()
    const qty = num(rest[1])
    return symbol && /^[A-Z0-9]{2,10}$/.test(symbol) && qty ? { type: 'ASSET_CRYPTO', symbol, qty } : null
  }
  if (upper === 'ADD') {
    const kind = rest[0]?.trim().toLowerCase() as ManualKind
    const name = rest[1]?.trim()
    const value = num(rest[2])
    const ccyRaw = (rest[3] ?? 'USD').trim().toUpperCase()
    const ccy = (['USD', 'TJS', 'EUR', 'RUB'] as const).find((c) => c === ccyRaw)
    if (!MANUAL_KINDS.includes(kind) || !name || !value || !ccy) return null
    return { type: 'ASSET_ADD', kind, name, value, ccy }
  }
  if (upper === 'REMOVE') {
    const name = rest.join(':').trim()
    return name ? { type: 'ASSET_REMOVE', name } : null
  }
  if (upper === 'SET') {
    const name = rest[0]?.trim()
    const value = num(rest[1])
    return name && value ? { type: 'ASSET_SET', name, value } : null
  }
  return null
}

function parseTag(word: string, body: string): AgentCommand | null {
  // NOTE keeps colons inside the text; everything else is colon-separated.
  if (word === 'NOTE') {
    const text = body.trim()
    return text ? { type: 'NOTE', text } : null
  }
  const args = body.split(':').map((s) => s.trim())
  switch (word) {
    case 'DRAW':
      // Raw pieces so labels keep their spacing around colons.
      return parseDraw(body.split(':'))
    case 'SIGNAL':
      return parseSignal(args)
    case 'ALERT':
      // Raw pieces: the reason may contain colons with spaces around them.
      return parseAlert(body.split(':'))
    case 'SYMBOL': {
      const symbol = args[0]?.toUpperCase().replace(/[^A-Z0-9]/g, '')
      return symbol && symbol.length >= 3 && symbol.length <= 15 ? { type: 'SYMBOL', symbol } : null
    }
    case 'TF': {
      const timeframe = AGENT_TIMEFRAMES.find((t) => t.toLowerCase() === args[0]?.toLowerCase())
      return timeframe ? { type: 'TIMEFRAME', timeframe } : null
    }
    case 'IND': {
      const indicator = AGENT_INDICATORS.find((i) => i === args[0]?.toUpperCase())
      const state = args[1]?.toUpperCase()
      if (!indicator || (state !== 'ON' && state !== 'OFF')) return null
      return { type: 'INDICATOR', indicator, enabled: state === 'ON' }
    }
    case 'CLEAR':
      return args[0]?.toUpperCase() === 'AI' ? { type: 'CLEAR_AI' } : null
    case 'ASSET':
      return parseAsset(args)
    default:
      return parseSite(word, args)
  }
}

/** A parsed command plus the exact tag text, so callers can dedupe while text streams in. */
export type ParsedCommand = { key: string; command: AgentCommand }

export function parseCommands(text: string): ParsedCommand[] {
  const out: ParsedCommand[] = []
  const seen = new Set<string>()
  for (const match of text.matchAll(TAG)) {
    const key = match[0]
    if (seen.has(key)) continue
    seen.add(key)
    const command = parseTag(match[1], match[2])
    if (command) out.push({ key, command })
  }
  return out
}

/** Removes every command tag, plus a dangling half-typed tag at the end while text streams. */
export function stripCommands(text: string): string {
  return text
    .replace(TAG, '')
    .replace(/[ \t]*\[(?:CIRCLE|HORIZONTAL|PATH|ZONE|TRENDLINE):[^\]\n]*\]/g, '')
    .replace(/\[(DRAW|SIGNAL|ALERT|NOTE|SYMBOL|TF|IND|CLEAR|ASSET|ERASE|MOVE|GO|SET|SHOT|WALLET|BACKTEST|SCAN|PORTFOLIO):[^\]]*\]/g, '')
    .replace(/\[[A-Z]{2,9}(:[^\]\n]*)?$/, '')
    // Some models wrap the tags in a code block with comments: without the tags only litter is left.
    .replace(/^\s*(```\w*|`+|\/\/.*)\s*$/gm, '')
    // "it bounces — [tag]." leaves a dash hanging before the full stop.
    .replace(/\s*[—–:-]\s+(?=[.!?](?:\s|$))/g, '')
    .replace(/[ \t]+[—–][ \t]*$/gm, '')
    .replace(/\s+(?=[.,!?](?:\s|$))/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
