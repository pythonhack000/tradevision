// The 9:00 Dushanbe morning brief: open trades against their stops, yesterday's result, and today's
// high-impact news for the currencies those trades depend on. Pure; the handler lives in tv-brief.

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
export function dushanbeDay(now: number): { start: number; end: number; label: string } {
  const local = new Date(now + DUSHANBE_OFFSET_MS)
  const startLocal = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate())
  const start = startLocal - DUSHANBE_OFFSET_MS
  const label = local.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' })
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

function fmt(n: number): string {
  return n.toLocaleString('ru-RU', { maximumFractionDigits: n >= 1000 ? 0 : n >= 1 ? 2 : 6 })
}

export function openLine(p: OpenFact): string {
  const side = p.side === 'long' ? 'лонг' : 'шорт'
  if (p.price === null) return `${p.symbol} ${side}: вход ${fmt(p.entry)}, стоп ${fmt(p.stop)}, цены сейчас нет`
  const cushion = stopCushion(p)
  const cushionText = cushion === null ? '' : `, до стопа ${Math.max(0, Math.round(cushion * 100))}% запаса`
  return `${p.symbol} ${side}: вход ${fmt(p.entry)}, сейчас ${fmt(p.price)}, стоп ${fmt(p.stop)}${p.take ? `, тейк ${fmt(p.take)}` : ''}${cushionText}`
}

export type Yesterday = { trades: number; pnl: number; against: number; againstPnl: number }

export function yesterdayLine(y: Yesterday): string | null {
  if (y.trades === 0) return null
  const money = `${y.pnl >= 0 ? '+' : '−'}$${fmt(Math.abs(y.pnl))}`
  const against = y.against ? `, из них ${y.against} против Лилит (${y.againstPnl >= 0 ? '+' : '−'}$${fmt(Math.abs(y.againstPnl))})` : ''
  return `Вчера закрыто сделок: ${y.trades}, итог ${money}${against}`
}

export function newsLine(e: CalendarEvent): string {
  return `${dushanbeTime(e.at)} ${e.currency}: ${e.title}`
}

/** Nothing worth a morning message: no open trades, no trades yesterday, no active alerts. */
export function isQuietMorning(open: number, y: Yesterday, activeAlerts: number): boolean {
  return open === 0 && y.trades === 0 && activeAlerts === 0
}
