// The heads-up a quarter of an hour before high-impact news that moves an open trade. Pure.
import { currenciesFor, type CalendarEvent } from '../brief/brief.ts'
import { fmt, type Lang } from '../speech.ts'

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

export function warningHeadline(e: CalendarEvent, now: number, lang: Lang = 'ru'): string {
  const minutes = Math.max(1, Math.round((e.at - now) / 60_000))
  return `${lang === 'en' ? `In ${minutes} min` : `Через ${minutes} мин`}: ${e.currency} ${e.title}`
}

function englishLine(p: WarnPosition): string {
  const distance = stopDistancePct(p)
  const now = p.price === null ? '' : `now ${fmt(p.price, 'en')}, `
  return `${p.symbol} ${p.side}: ${now}stop ${fmt(p.stop, 'en')}${distance === null ? '' : ` (${distance.toFixed(1)}% away)`}`
}

export function warningLine(p: WarnPosition, lang: Lang = 'ru'): string {
  if (lang === 'en') return englishLine(p)
  const side = p.side === 'long' ? 'лонг' : 'шорт'
  const distance = stopDistancePct(p)
  const now = p.price === null ? '' : `сейчас ${fmt(p.price, 'ru')}, `
  return `${p.symbol} ${side}: ${now}стоп ${fmt(p.stop, 'ru')}${distance === null ? '' : ` (${distance.toFixed(1).replace('.', ',')}% от цены)`}`
}
