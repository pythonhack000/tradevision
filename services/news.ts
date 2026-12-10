// News screen data: this week's economic calendar and the crypto feed with Lilith's read of it,
// both from the tv-news function (it caches the sources, so the browser never hits them).

import { LANG, LOCALE, tr } from '../utils/i18n'
import { marketTicker } from './markets'

const NEWS_URL = import.meta.env.VITE_TV_NEWS_URL ?? 'https://fzxsjayanbuteheazmxe.supabase.co/functions/v1/tv-news'

export type Impact = 'High' | 'Medium' | 'Low'
export type CalendarEvent = { at: number; currency: string; title: string; impact: Impact; forecast?: string; previous?: string }
export type Direction = 'up' | 'down' | 'flat'
export type Headline = { title: string; link: string; source: string; at: number }
export type CryptoNews = {
  headlines: Headline[]
  fearGreed: { value: number; label: string } | null
  mood: { direction: Direction; summary: string; coins: { symbol: string; direction: Direction; why: string }[] } | null
  /** Lilith's news calls graded against BTC a day later. */
  score: NewsScore | null
  sources: string[]
  updatedAt: number
}
export type NewsScore = { hits: number; total: number; nextCheckAt: number | null }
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
        score: c.score && typeof c.score.hits === 'number' && typeof c.score.total === 'number' ? c.score : null,
        sources: Array.isArray(c.sources) ? c.sources : [],
        updatedAt: typeof c.updatedAt === 'number' ? c.updatedAt : Date.now(),
      }
    : null
  return { calendar, crypto }
}

const SAVED_KEY = 'tb.news'
/** Older than this, last visit's news is history rather than news. */
const SAVED_MAX_AGE_MS = 24 * 60 * 60_000

function saveNews(news: News): void {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify({ at: Date.now(), news }))
  } catch (error) {
    console.warn('News not saved', error)
  }
}

/** The news of the last visit, shown while the fresh ones load. */
export function savedNews(now = Date.now()): News | null {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED_KEY) ?? 'null') as { at?: number; news?: unknown } | null
    return saved && typeof saved.at === 'number' && now - saved.at < SAVED_MAX_AGE_MS ? parseNews(saved.news) : null
  } catch {
    return null
  }
}

/** The server answers with its last copy and refreshes it afterwards: past this age a newer one is on the way. */
const SERVER_TTL_MS = 20 * 60_000
export const isNewsStale = (news: News, now = Date.now()): boolean => Boolean(news.crypto && now - news.crypto.updatedAt > SERVER_TTL_MS)

const FETCH_TIMEOUT_MS = 30_000

export async function fetchNews(): Promise<News> {
  const res = await fetch(NEWS_URL, { method: 'POST', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { 'Content-Type': 'application/json' }, body: '{}' })
  if (!res.ok) throw new Error(`news_http_${res.status}`)
  const news = parseNews(await res.json())
  saveNews(news)
  return news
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
    const label = d.toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' })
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
  if (minutes < 60) return tr('через {0} мин', minutes)
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return tr('через {0} ч{1}', hours, minutes % 60 ? tr(' {0} мин', minutes % 60) : '')
  return tr('через {0} д', Math.floor(hours / 24))
}

const FEAR_GREED_RU: Record<string, string> = {
  'Extreme Fear': tr('дикий страх'), Fear: tr('страх'), Neutral: tr('нейтрально'), Greed: tr('жадность'), 'Extreme Greed': tr('дикая жадность'),
}

export function fearGreedLabel(label: string): string {
  return FEAR_GREED_RU[label] ?? label
}

export const DIRECTION_LABEL: Record<Direction, string> = { up: tr('вверх'), down: tr('вниз'), flat: tr('боком') }

const NEWS_CACHE_MS = 5 * 60_000
let cache: { at: number; promise: Promise<News> } | null = null

/** One shared fetch for every screen; refetched after five minutes or after a failure. */
export function loadNews(now = Date.now(), isForced = false): Promise<News> {
  if (!isForced && cache && now - cache.at < NEWS_CACHE_MS) return cache.promise
  const promise = fetchNews().catch((error: unknown) => {
    cache = null
    throw error
  })
  cache = { at: now, promise }
  return promise
}

/** Strong news this close to an entry blocks it; within the look-ahead it is a warning. */
export const NEWS_BLOCK_MIN = 30
export const NEWS_LOOKAHEAD_MIN = 240

export type EntryNews = {
  event: CalendarEvent | null
  minutesToEvent: number | null
  /** The crypto news flow points the other way from the trade. */
  isAgainstMood: boolean
  moodLine: string | null
}

const isCryptoSymbol = (symbol: string) => !FX.test(symbol) && marketTicker(symbol) === null

/** What the news says about entering `symbol` on `side` right now. */
export function newsForEntry(news: News | null, symbol: string, side: 'long' | 'short', now: number): EntryNews {
  const empty: EntryNews = { event: null, minutesToEvent: null, isAgainstMood: false, moodLine: null }
  if (!news) return empty
  const currencies = currenciesFor(symbol)
  const event = news.calendar
    .filter((e) => e.impact === 'High' && currencies.includes(e.currency) && e.at > now && e.at - now <= NEWS_LOOKAHEAD_MIN * 60_000)
    .sort((a, b) => a.at - b.at)[0] ?? null
  const minutesToEvent = event ? Math.max(1, Math.round((event.at - now) / 60_000)) : null
  const mood = isCryptoSymbol(symbol) ? news.crypto?.mood ?? null : null
  if (!mood) return { ...empty, event, minutesToEvent }
  const coin = mood.coins.find((c) => symbol.startsWith(c.symbol))
  const direction = coin?.direction ?? mood.direction
  const isAgainstMood = (side === 'long' && direction === 'down') || (side === 'short' && direction === 'up')
  // Lilith's written read comes from the server in Russian, so English keeps only the direction.
  const moodLine = LANG === 'en' ? `News mood for ${coin?.symbol ?? 'crypto'}: ${DIRECTION_LABEL[direction]}.` : coin ? tr('{0} по новостям {1}: {2}', coin.symbol, DIRECTION_LABEL[direction], coin.why) : tr('Крипто-фон {0}: {1}', DIRECTION_LABEL[direction], mood.summary)
  return { event, minutesToEvent, isAgainstMood, moodLine }
}

/** «Права 7 из 12 (58%)», or when the next call gets checked while nothing is graded yet. */
export function scoreText(score: NewsScore | null, now: number): string | null {
  if (!score) return null
  if (score.total > 0) {
    return tr('По новостям Лилит права {0} из {1} ({2}%), проверка по BTC через сутки.', score.hits, score.total, Math.round((score.hits / score.total) * 100))
  }
  return score.nextCheckAt ? tr('Счёт только копится: первый вывод проверю по BTC {0}.', untilText(score.nextCheckAt, now)) : null
}
