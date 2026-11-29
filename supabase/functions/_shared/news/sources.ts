// Where the news comes from: the ForexFactory weekly calendar, crypto news feeds, Reddit's RSS
// and the Fear & Greed index. Every source is cached; one dead feed never breaks the rest.
import { parseCalendar, type CalendarEvent } from '../brief/brief.ts'
import { runChain } from '../ai/chain.ts'
import { coolProvider, coolingProviders, countUsage } from '../ai/memoryStore.ts'
import { LIMITS } from '../ai/limits.ts'
import { cached } from './cache.ts'
import { mergeHeadlines, parseFeed, type Headline } from './rss.ts'
import { moodMessages, parseFearGreed, parseMood, type FearGreed, type Mood } from './mood.ts'

const CALENDAR_URL = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json'
const FEAR_GREED_URL = 'https://api.alternative.me/fng/?limit=1'
const FEEDS: readonly { url: string; source: string }[] = [
  { url: 'https://cointelegraph.com/rss', source: 'Cointelegraph' },
  { url: 'https://www.coindesk.com/arc/outboundfeeds/rss', source: 'CoinDesk' },
  { url: 'https://decrypt.co/feed', source: 'Decrypt' },
  { url: 'https://bitcoinmagazine.com/.rss/full/', source: 'Bitcoin Magazine' },
  { url: 'https://old.reddit.com/r/Bitcoin/.rss', source: 'r/Bitcoin' },
  { url: 'https://old.reddit.com/r/CryptoCurrency/.rss', source: 'r/CryptoCurrency' },
]
const CALENDAR_TTL_MS = 60 * 60_000
const CRYPTO_TTL_MS = 20 * 60_000
const UPSTREAM_TIMEOUT_MS = 10_000
const MOOD_TIMEOUT_MS = 15_000
const HEADLINES_KEPT = 40
const USER_AGENT = 'Mozilla/5.0 (compatible; tradeboard/1.0)'
const GLOBAL_BUCKET = '*'

async function fetchText(url: string): Promise<string | null> {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, redirect: 'follow', signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) })
  if (!res.ok) {
    console.warn(`news fetch ${url} answered ${res.status}`)
    return null
  }
  return await res.text()
}

export async function getCalendar(): Promise<CalendarEvent[]> {
  const raw = await cached<unknown[]>('ff_week', CALENDAR_TTL_MS, async () => {
    const text = await fetchText(CALENDAR_URL)
    const parsed = text ? JSON.parse(text) : null
    return Array.isArray(parsed) && parsed.length ? parsed : null
  })
  return parseCalendar(raw ?? [])
}

export type CryptoNews = { headlines: Headline[]; fearGreed: FearGreed | null; mood: Mood | null; sources: string[]; updatedAt: number }

async function lilithMood(headlines: Headline[], fearGreed: FearGreed | null): Promise<Mood | null> {
  if (!headlines.length) return null
  const usage = await countUsage(GLOBAL_BUCKET)
  if (usage.day_count > LIMITS.globalPerDay) return null
  const cooling = await coolingProviders()
  const result = await runChain(
    () => moodMessages(headlines, fearGreed),
    { fetch, getEnv: (name) => Deno.env.get(name), isCooling: (id) => cooling.has(id), cool: coolProvider, timeoutMs: MOOD_TIMEOUT_MS },
  )
  return result.ok ? parseMood(result.text) : null
}

async function loadCrypto(): Promise<CryptoNews | null> {
  const [feeds, fngRaw] = await Promise.all([
    Promise.all(FEEDS.map(async (f) => {
      try {
        const xml = await fetchText(f.url)
        return xml ? parseFeed(xml, f.source) : []
      } catch (error) {
        console.warn(`news feed ${f.source} failed`, error)
        return []
      }
    })),
    fetchText(FEAR_GREED_URL).then((t) => (t ? JSON.parse(t) : null)).catch(() => null),
  ])
  const headlines = mergeHeadlines(feeds, HEADLINES_KEPT)
  if (!headlines.length) return null
  const fearGreed = parseFearGreed(fngRaw)
  const mood = await lilithMood(headlines, fearGreed).catch((error) => {
    console.warn('crypto mood failed', error)
    return null
  })
  const sources = FEEDS.filter((_f, i) => feeds[i].length > 0).map((f) => f.source)
  return { headlines, fearGreed, mood, sources, updatedAt: Date.now() }
}

export function getCryptoNews(): Promise<CryptoNews | null> {
  return cached('crypto_news', CRYPTO_TTL_MS, loadCrypto)
}
