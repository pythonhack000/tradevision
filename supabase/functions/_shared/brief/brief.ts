// The 9:00 Dushanbe morning brief: open trades against their stops, yesterday's result, and today's
// high-impact news for the currencies those trades depend on. Pure; the handler lives in tv-brief.

import { fmt, type Lang } from '../speech.ts'

/** Dushanbe has no daylight saving: UTC+5 all year. */
export const DUSHANBE_OFFSET_MS = 5 * 3600 * 1000

export type CalendarEvent = { at: number; currency: string; title: string; impact: 'High' | 'Medium' | 'Low'; forecast?: string; previous?: string }

/** ForexFactory's weekly JSON; malformed rows are dropped. */
export function parseCalendar(raw: unknown): CalendarEvent[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((e) => {
    if (!e || typeof e !== 'object') return []
    const { title, country, date, impact, forecast, previous } = e as Record<string, unknown>
    const at = typeof date === 'string' ? Date.parse(date) : Number.NaN
    if (typeof title !== 'string' || typeof country !== 'string' || !Number.isFinite(at)) return []
    if (impact !== 'High' && impact !== 'Medium' && impact !== 'Low') return []
    const extra = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
    return [{ at, currency: country, title, impact, forecast: extra(forecast), previous: extra(previous) }]
  })
}

/** Start and end (ms UTC) of the Dushanbe calendar day that contains `now`. */
export function dushanbeDay(now: number, lang: Lang = 'ru'): { start: number; end: number; label: string } {
  const local = new Date(now + DUSHANBE_OFFSET_MS)
  const startLocal = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate())
  const start = startLocal - DUSHANBE_OFFSET_MS
  const label = local.toLocaleDateString(lang === 'en' ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' })
  return { start, end: start + 24 * 3600 * 1000, label }
}

export function dushanbeTime(at: number): string {
  const d = new Date(at + DUSHANBE_OFFSET_MS)
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
}

const CRYPTO_AND_STOCK_CCY = ['USD']

/** Currencies whose news moves a symbol: both sides of a forex pair, the dollar for the rest. */
export function currenciesFor(symbol: string): string[] {
  const fx = /^(EUR|GBP|USD|JPY|AUD|NZD|CAD|CHF)(EUR|GBP|USD|JPY|AUD|NZD|CAD|CHF)$/.exec(symbol)
  if (fx) return [fx[1], fx[2]]
  return CRYPTO_AND_STOCK_CCY
}

/** High-impact events of the day for the given symbols, earliest first. */
export function newsFor(events: readonly CalendarEvent[], symbols: readonly string[], day: { start: number; end: number }): CalendarEvent[] {
  const currencies = new Set(symbols.flatMap(currenciesFor))
  return events
    .filter((e) => e.impact === 'High' && currencies.has(e.currency) && e.at >= day.start && e.at < day.end)
    .sort((a, b) => a.at - b.at)
}

export type OpenFact = { symbol: string; side: 'long' | 'short'; entry: number; stop: number; take: number; price: number | null }

/** How far price is from the stop, as a share of the entry-to-stop distance (1 = untouched, 0 = at the stop). */
export function stopCushion(p: OpenFact): number | null {
  if (p.price === null) return null
  const risk = Math.abs(p.entry - p.stop)
  if (risk === 0) return null
  const left = p.side === 'long' ? p.price - p.stop : p.stop - p.price
  return left / risk
}

export function openLine(p: OpenFact, lang: Lang = 'ru'): string {
  const cushion = stopCushion(p)
  const left = cushion === null ? null : Math.max(0, Math.round(cushion * 100))
  if (lang === 'en') {
    const now = p.price === null ? 'no price right now' : `now ${fmt(p.price, 'en')}`
    return `${p.symbol} ${p.side}: entry ${fmt(p.entry, 'en')}, ${now}, stop ${fmt(p.stop, 'en')}${p.take ? `, take ${fmt(p.take, 'en')}` : ''}${left === null ? '' : `, ${left}% left to the stop`}`
  }
  const side = p.side === 'long' ? 'лонг' : 'шорт'
  if (p.price === null) return `${p.symbol} ${side}: вход ${fmt(p.entry, lang)}, стоп ${fmt(p.stop, lang)}, цены сейчас нет`
  const cushionText = left === null ? '' : `, до стопа ${left}% запаса`
  return `${p.symbol} ${side}: вход ${fmt(p.entry, lang)}, сейчас ${fmt(p.price, lang)}, стоп ${fmt(p.stop, lang)}${p.take ? `, тейк ${fmt(p.take, lang)}` : ''}${cushionText}`
}

export type Yesterday = { trades: number; pnl: number; against: number; againstPnl: number }

export function yesterdayLine(y: Yesterday, lang: Lang = 'ru'): string | null {
  if (y.trades === 0) return null
  const money = `${y.pnl >= 0 ? '+' : '−'}$${fmt(Math.abs(y.pnl), lang)}`
  if (lang === 'en') {
    const bad = y.against ? `, ${y.against} of them against Lilith (${y.againstPnl >= 0 ? '+' : '−'}$${fmt(Math.abs(y.againstPnl), 'en')})` : ''
    return `Trades closed yesterday: ${y.trades}, total ${money}${bad}`
  }
  const against = y.against ? `, из них ${y.against} против Лилит (${y.againstPnl >= 0 ? '+' : '−'}$${fmt(Math.abs(y.againstPnl), lang)})` : ''
  return `Вчера закрыто сделок: ${y.trades}, итог ${money}${against}`
}

export function newsLine(e: CalendarEvent): string {
  return `${dushanbeTime(e.at)} ${e.currency}: ${e.title}`
}

/** Nothing worth a morning message: no open trades, no trades yesterday, no active alerts. */
export function isQuietMorning(open: number, y: Yesterday, activeAlerts: number): boolean {
  return open === 0 && y.trades === 0 && activeAlerts === 0
}
