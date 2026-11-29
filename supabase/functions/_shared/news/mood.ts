// Lilith's read of the crypto headlines: where the crowd leans and why. Pure: the prompt and the
// strict parse of her JSON answer.
import type { ChatMessage } from '../ai/chain.ts'
import { PERSONA } from '../ai/persona.ts'
import type { Headline } from './rss.ts'

export type Direction = 'up' | 'down' | 'flat'
export type CoinMood = { symbol: string; direction: Direction; why: string }
export type Mood = { direction: Direction; summary: string; coins: CoinMood[] }
export type FearGreed = { value: number; label: string }

const HEADLINES_FOR_MOOD = 30
const SUMMARY_MAX = 600
const WHY_MAX = 200
const MAX_COINS = 5
const COIN = /^[A-Z0-9]{2,10}$/
const DIRECTIONS: readonly Direction[] = ['up', 'down', 'flat']

const TASK = `Ниже свежие заголовки крипто-новостей и Reddit с временем публикации и индекс страха и жадности.
Сделай вывод: куда сейчас склоняется рынок по новостному фону, какие монеты в центре внимания и почему.
Это настроение новостей, а не сигнал на вход: так и скажи, если фон смешанный.
Ответь ТОЛЬКО JSON без пояснений вокруг:
{"direction":"up|down|flat","summary":"2-3 короткие строки в твоём стиле с конкретикой из заголовков","coins":[{"symbol":"BTC","direction":"up|down|flat","why":"одна строка"}]}
Не больше ${MAX_COINS} монет. Не выдумывай событий, которых нет в заголовках.`

export function moodMessages(headlines: readonly Headline[], fng: FearGreed | null): ChatMessage[] {
  const lines = headlines.slice(0, HEADLINES_FOR_MOOD).map((h) => `- [${new Date(h.at).toISOString().slice(0, 16)}Z, ${h.source}] ${h.title}`)
  const facts = [
    fng ? `Индекс страха и жадности: ${fng.value} (${fng.label}).` : 'Индекса страха и жадности нет.',
    'Заголовки:',
    ...lines,
  ].join('\n')
  return [{ role: 'system', content: `${PERSONA}\n\n${TASK}` }, { role: 'user', content: facts }]
}

const isDirection = (v: unknown): v is Direction => typeof v === 'string' && (DIRECTIONS as readonly string[]).includes(v)
const clean = (v: string, max: number) => v.replace(/\[[A-Z]+:[^\]]*\]/g, '').replace(/[ \t]+/g, ' ').trim().slice(0, max)

export function parseMood(text: string): Mood | null {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  let raw: unknown
  try {
    raw = JSON.parse(text.slice(start, end + 1))
  } catch {
    return null
  }
  if (!raw || typeof raw !== 'object') return null
  const { direction, summary, coins } = raw as Record<string, unknown>
  if (!isDirection(direction) || typeof summary !== 'string' || !summary.trim()) return null
  const parsedCoins = (Array.isArray(coins) ? coins : []).flatMap((c): CoinMood[] => {
    if (!c || typeof c !== 'object') return []
    const { symbol, direction: d, why } = c as Record<string, unknown>
    const sym = typeof symbol === 'string' ? symbol.trim().toUpperCase() : ''
    if (!COIN.test(sym) || !isDirection(d) || typeof why !== 'string' || !why.trim()) return []
    return [{ symbol: sym, direction: d, why: clean(why, WHY_MAX) }]
  }).slice(0, MAX_COINS)
  return { direction, summary: clean(summary, SUMMARY_MAX), coins: parsedCoins }
}

export function parseFearGreed(raw: unknown): FearGreed | null {
  const first = (raw as { data?: { value?: unknown; value_classification?: unknown }[] } | null)?.data?.[0]
  const value = Number(first?.value)
  if (!Number.isFinite(value) || value < 0 || value > 100 || typeof first?.value_classification !== 'string') return null
  return { value, label: first.value_classification }
}
