// Server side of the trades opened from «Хочу войти»: validation of what the browser sends, the
// stop/take check between two price readings, and the Telegram text. Pure.

import { fmt, type Lang } from '../speech.ts'

export type PositionIn = {
  id: string
  accountName: string
  symbol: string
  side: 'long' | 'short'
  entry: number
  stop: number
  take: number
  units: number
  gate: 'go' | 'no_go'
  openedAt: number
}

const MAX_POSITIONS = 50
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SYMBOL = /^[A-Z0-9]{3,15}$/
const isPositive = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0

export function parsePositions(raw: unknown): PositionIn[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_POSITIONS) return null
  const out: PositionIn[] = []
  for (const p of raw) {
    if (!p || typeof p !== 'object') return null
    const { id, accountName, symbol, side, entry, stop, take, units, gate, openedAt } = p as Record<string, unknown>
    if (typeof id !== 'string' || !UUID.test(id)) return null
    if (typeof symbol !== 'string' || !SYMBOL.test(symbol)) return null
    if (side !== 'long' && side !== 'short') return null
    if (gate !== 'go' && gate !== 'no_go') return null
    if (!isPositive(entry) || !isPositive(stop) || !isPositive(units) || !isPositive(openedAt)) return null
    if (typeof take !== 'number' || !Number.isFinite(take) || take < 0) return null
    // A stop on the wrong side would close the trade at once with a fake result.
    if (side === 'long' ? stop >= entry : stop <= entry) return null
    const name = typeof accountName === 'string' && accountName.trim() ? accountName.trim().slice(0, 60) : 'Счёт'
    out.push({ id, accountName: name, symbol, side, entry, stop, take, units, gate, openedAt })
  }
  return out
}

export type Hit = { reason: 'take' | 'stop'; price: number }

/**
 * Whether price touched the stop or the take between the previous reading and now. Both inside the
 * same step count as the stop: the order inside it is unknown, so the cautious result is booked.
 */
export function positionHit(p: Pick<PositionIn, 'side' | 'stop' | 'take'>, previous: number, now: number): Hit | null {
  const low = Math.min(previous, now)
  const high = Math.max(previous, now)
  const hitStop = p.side === 'long' ? low <= p.stop : high >= p.stop
  const hitTake = p.take > 0 && (p.side === 'long' ? high >= p.take : low <= p.take)
  if (hitStop) return { reason: 'stop', price: p.stop }
  if (hitTake) return { reason: 'take', price: p.take }
  return null
}

export function positionPnl(p: Pick<PositionIn, 'side' | 'entry' | 'units'>, exit: number): number {
  return Math.round((p.side === 'long' ? exit - p.entry : p.entry - exit) * p.units * 100) / 100
}

export type ClosedFacts = {
  symbol: string; side: 'long' | 'short'; accountName: string; entry: number; exit: number
  reason: 'take' | 'stop'; pnl: number; gate: 'go' | 'no_go'
  /** Trades entered against Lilith in the last 7 days, this one included, and their total result. */
  againstWeek: { count: number; pnl: number }
}

export function closedHeadline(f: ClosedFacts, lang: Lang = 'ru'): string {
  const what = f.reason === 'take' ? 'Тейк' : 'Стоп'
  const money = `${f.pnl >= 0 ? '+' : '−'}$${fmt(Math.abs(f.pnl), lang)}`
  if (lang === 'en') return `${f.reason === 'take' ? 'Take' : 'Stop'} on ${f.symbol} ${f.side}, ${money}`
  return `${what} по ${f.symbol} ${f.side === 'long' ? 'лонг' : 'шорт'}, ${money}`
}

export function closedDetails(f: ClosedFacts, lang: Lang = 'ru'): string {
  if (lang === 'en') return `Entry ${fmt(f.entry, lang)} → exit ${fmt(f.exit, lang)}, account “${f.accountName}”.${f.gate === 'no_go' ? " The entry was against Lilith's verdict." : ''}`
  return `Вход ${fmt(f.entry, lang)} → выход ${fmt(f.exit, lang)}, счёт «${f.accountName}».${f.gate === 'no_go' ? ' Вход был против вердикта Лилит.' : ''}`
}
