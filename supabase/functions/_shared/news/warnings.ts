// The heads-up a quarter of an hour before high-impact news that moves an open trade. Pure.
import { currenciesFor, type CalendarEvent } from '../brief/brief.ts'

export const WARN_LEAD_MS = 15 * 60_000

/** High-impact events starting within the lead time from now. */
export function eventsToWarn(events: readonly CalendarEvent[], now: number, leadMs = WARN_LEAD_MS): CalendarEvent[] {
  return events.filter((e) => e.impact === 'High' && e.at > now && e.at - now <= leadMs)
}

export function eventKey(e: CalendarEvent): string {
  return `${e.at}|${e.currency}|${e.title}`
}

export function affectedBy<T extends { symbol: string }>(e: CalendarEvent, positions: readonly T[]): T[] {
  return positions.filter((p) => currenciesFor(p.symbol).includes(e.currency))
}

export type WarnPosition = { symbol: string; side: 'long' | 'short'; entry: number; stop: number; price: number | null }

/** How far the stop is from the current price, in percent of the price. */
export function stopDistancePct(p: WarnPosition): number | null {
  if (p.price === null || p.price <= 0) return null
  return (Math.abs(p.price - p.stop) / p.price) * 100
}

function fmt(n: number): string {
  return n.toLocaleString('ru-RU', { maximumFractionDigits: n >= 1000 ? 0 : n >= 1 ? 2 : 6 })
}

export function warningHeadline(e: CalendarEvent, now: number): string {
  const minutes = Math.max(1, Math.round((e.at - now) / 60_000))
  return `Через ${minutes} мин: ${e.currency} ${e.title}`
}

export function warningLine(p: WarnPosition): string {
  const side = p.side === 'long' ? 'лонг' : 'шорт'
  const distance = stopDistancePct(p)
  const now = p.price === null ? '' : `сейчас ${fmt(p.price)}, `
  return `${p.symbol} ${side}: ${now}стоп ${fmt(p.stop)}${distance === null ? '' : ` (${distance.toFixed(1).replace('.', ',')}% от цены)`}`
}
