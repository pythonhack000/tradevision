// Where the news comes from: the ForexFactory weekly calendar, crypto news feeds, Reddit's RSS
// and the Fear & Greed index. Every source is cached; one dead feed never breaks the rest.
import { parseCalendar, type CalendarEvent } from '../brief/brief.ts'
import { runChain } from '../ai/chain.ts'
import { coolProvider, coolingProviders, countUsage } from '../ai/memoryStore.ts'
import { LIMITS } from '../ai/limits.ts'
import { sql } from '../db.ts'
import { cached, cachedFast } from './cache.ts'
import { CALL_HORIZON_MS, isCallDue, isHit, newsScore, type NewsScore } from './score.ts'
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
const BTC_TICKER_URL = 'https://data-api.binance.vision/api/v3/ticker/price?symbol=BTCUSDT'
const BTC_MINUTE_URL = 'https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=1m&limit=1&startTime='
const GRADE_BATCH = 20
const SCORE_HISTORY = 500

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

export type CryptoNews = { headlines: Headline[]; fearGreed: FearGreed | null; mood: Mood | null; score: NewsScore | null; sources: string[]; updatedAt: number }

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

async function btcNow(): Promise<number | null> {
  const text = await fetchText(BTC_TICKER_URL)
  const price = text ? Number((JSON.parse(text) as { price?: string }).price) : Number.NaN
  return price > 0 ? price : null
}

/** BTC at a past moment: the open of that minute's candle. */
async function btcAt(at: number): Promise<number | null> {
  const text = await fetchText(`${BTC_MINUTE_URL}${Math.floor(at)}`)
  const rows = text ? JSON.parse(text) as unknown[][] : []
  const price = Number(rows[0]?.[1])
  return price > 0 ? price : null
}

/** Grades calls a day old, saves a new call when one is due, and returns the running score. */
async function updateScore(mood: Mood | null): Promise<NewsScore> {
  const due = await sql`select id, made_at, direction, btc_from from tv.news_calls
    where outcome is null and made_at <= now() - interval '24 hours' order by made_at limit ${GRADE_BATCH}`
  for (const call of due) {
    const to = await btcAt(new Date(call.made_at).getTime() + CALL_HORIZON_MS)
    if (to === null) continue
    const outcome = isHit(call.direction, Number(call.btc_from), to) ? 'hit' : 'miss'
    await sql`update tv.news_calls set btc_to = ${to}, outcome = ${outcome}, graded_at = now() where id = ${call.id}`
  }
  if (mood) {
    const [last] = await sql`select max(made_at) as at from tv.news_calls`
    if (isCallDue(last?.at ? new Date(last.at).getTime() : null, Date.now())) {
      const price = await btcNow()
      if (price !== null) await sql`insert into tv.news_calls (direction, btc_from) values (${mood.direction}, ${price})`
    }
  }
  const rows = await sql`select made_at, outcome from tv.news_calls order by made_at desc limit ${SCORE_HISTORY}`
  return newsScore(rows.map((r) => ({ madeAt: new Date(r.made_at).getTime(), outcome: r.outcome })))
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
  const score = await updateScore(mood).catch((error) => {
    console.warn('news score failed', error)
    return null
  })
  const sources = FEEDS.filter((_f, i) => feeds[i].length > 0).map((f) => f.source)
  return { headlines, fearGreed, mood, score, sources, updatedAt: Date.now() }
}

export function getCryptoNews(): Promise<CryptoNews | null> {
  return cachedFast('crypto_news', CRYPTO_TTL_MS, loadCrypto)
}
