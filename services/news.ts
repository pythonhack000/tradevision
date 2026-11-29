// News screen data: this week's economic calendar and the crypto feed with Lilith's read of it,
// both from the tv-news function (it caches the sources, so the browser never hits them).

const NEWS_URL = import.meta.env.VITE_TV_NEWS_URL ?? 'https://fzxsjayanbuteheazmxe.supabase.co/functions/v1/tv-news'

export type Impact = 'High' | 'Medium' | 'Low'
export type CalendarEvent = { at: number; currency: string; title: string; impact: Impact; forecast?: string; previous?: string }
export type Direction = 'up' | 'down' | 'flat'
export type Headline = { title: string; link: string; source: string; at: number }
export type CryptoNews = {
  headlines: Headline[]
  fearGreed: { value: number; label: string } | null
  mood: { direction: Direction; summary: string; coins: { symbol: string; direction: Direction; why: string }[] } | null
  sources: string[]
  updatedAt: number
}
export type News = { calendar: CalendarEvent[]; crypto: CryptoNews | null }

const IMPACTS: readonly Impact[] = ['High', 'Medium', 'Low']

function isEvent(e: unknown): e is CalendarEvent {
  const v = e as Partial<CalendarEvent> | null
  return !!v && typeof v.at === 'number' && typeof v.currency === 'string' && typeof v.title === 'string' && IMPACTS.includes(v.impact as Impact)
}

function isHeadline(h: unknown): h is Headline {
  const v = h as Partial<Headline> | null
  return !!v && typeof v.title === 'string' && typeof v.link === 'string' && /^https:\/\//.test(v.link) && typeof v.at === 'number'
}

/** Keeps only well-formed rows: a bad row from upstream must not break the screen. */
export function parseNews(raw: unknown): News {
  const body = (raw ?? {}) as { calendar?: unknown; crypto?: Partial<CryptoNews> | null }
  const calendar = Array.isArray(body.calendar) ? body.calendar.filter(isEvent) : []
  const c = body.crypto
  const crypto: CryptoNews | null = c && Array.isArray(c.headlines)
    ? {
        headlines: c.headlines.filter(isHeadline),
        fearGreed: c.fearGreed && typeof c.fearGreed.value === 'number' ? c.fearGreed : null,
        mood: c.mood && typeof c.mood.summary === 'string' ? { ...c.mood, coins: Array.isArray(c.mood.coins) ? c.mood.coins : [] } : null,
        sources: Array.isArray(c.sources) ? c.sources : [],
        updatedAt: typeof c.updatedAt === 'number' ? c.updatedAt : Date.now(),
      }
    : null
  return { calendar, crypto }
}

export async function fetchNews(): Promise<News> {
  const res = await fetch(NEWS_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
  if (!res.ok) throw new Error(`news_http_${res.status}`)
  return parseNews(await res.json())
}

const FX = /^(EUR|GBP|USD|JPY|AUD|NZD|CAD|CHF)(EUR|GBP|USD|JPY|AUD|NZD|CAD|CHF)$/

/** Currencies whose news moves a symbol: both sides of a forex pair, the dollar for everything else. */
export function currenciesFor(symbol: string): string[] {
  const fx = FX.exec(symbol)
  return fx ? [fx[1], fx[2]] : ['USD']
}

export type CalendarDay = { key: string; label: string; events: CalendarEvent[] }

/** Events grouped by local day, in time order, optionally only high-impact ones. */
export function calendarDays(events: readonly CalendarEvent[], isImportantOnly: boolean): CalendarDay[] {
  const days = new Map<string, CalendarDay>()
  for (const e of [...events].sort((a, b) => a.at - b.at)) {
    if (isImportantOnly && e.impact !== 'High') continue
    const d = new Date(e.at)
    const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
    const label = d.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })
    const day = days.get(key) ?? { key, label, events: [] }
    days.set(key, { ...day, events: [...day.events, e] })
  }
  return [...days.values()]
}

export function nextImportant(events: readonly CalendarEvent[], now: number): CalendarEvent | null {
  return [...events].filter((e) => e.impact === 'High' && e.at > now).sort((a, b) => a.at - b.at)[0] ?? null
}

/** «через 2 ч 15 мин», «через 7 мин». */
export function untilText(at: number, now: number): string {
  const minutes = Math.max(1, Math.round((at - now) / 60_000))
  if (minutes < 60) return `через ${minutes} мин`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `через ${hours} ч${minutes % 60 ? ` ${minutes % 60} мин` : ''}`
  return `через ${Math.floor(hours / 24)} д`
}

const FEAR_GREED_RU: Record<string, string> = {
  'Extreme Fear': 'дикий страх', Fear: 'страх', Neutral: 'нейтрально', Greed: 'жадность', 'Extreme Greed': 'дикая жадность',
}

export function fearGreedLabel(label: string): string {
  return FEAR_GREED_RU[label] ?? label
}

export const DIRECTION_LABEL: Record<Direction, string> = { up: 'вверх', down: 'вниз', flat: 'боком' }
