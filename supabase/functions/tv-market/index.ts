// Candles for stocks, metals, oil and forex: the browser cannot call Yahoo Finance (no CORS).
// GET ?ticker=AAPL&tf=1D[&before=unixSeconds] -> { candles: [...] }, oldest first.
import { ALLOWED_ORIGINS } from '../_shared/http.ts'
import { aggregate, PAGES, pageWindow, parseYahooChart, TICKER, TIMEFRAMES, type Timeframe } from '../_shared/market/yahoo.ts'

const UPSTREAM_TIMEOUT_MS = 10_000
/** Prices move; a minute of edge caching is plenty and spares Yahoo repeat calls. */
const CACHE_SECONDS = 60

function headers(origin: string | null): Record<string, string> {
  const allowed = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    Vary: 'Origin',
    'Content-Type': 'application/json',
  }
}

Deno.serve(async (req) => {
  const base = headers(req.headers.get('origin'))
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: base })
  if (req.method !== 'GET') return new Response(JSON.stringify({ error: 'method_not_allowed' }), { status: 405, headers: base })

  const url = new URL(req.url)
  const ticker = url.searchParams.get('ticker') ?? ''
  const tf = url.searchParams.get('tf') as Timeframe
  const beforeRaw = url.searchParams.get('before')
  const before = beforeRaw === null ? null : Number(beforeRaw)
  if (!TICKER.test(ticker) || !TIMEFRAMES.includes(tf) || (before !== null && !(before > 0))) {
    return new Response(JSON.stringify({ error: 'bad_request' }), { status: 400, headers: base })
  }

  const { period1, period2 } = pageWindow(tf, before, Date.now() / 1000)
  const page = PAGES[tf]
  const upstream = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=${page.interval}&period1=${period1}&period2=${period2}`
  try {
    const res = await fetch(upstream, { headers: { 'User-Agent': 'Mozilla/5.0 tradeboard' }, signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) })
    if (!res.ok) {
      console.warn('tv-market upstream', res.status, ticker, tf)
      return new Response(JSON.stringify({ error: 'upstream', status: res.status }), { status: 502, headers: base })
    }
    const parsed = parseYahooChart(await res.json())
    const candles = (page.bucket ? aggregate(parsed, page.bucket) : parsed).filter((c) => before === null || c.time < before)
    return new Response(JSON.stringify({ candles }), { status: 200, headers: { ...base, 'Cache-Control': `public, max-age=${CACHE_SECONDS}` } })
  } catch (error) {
    console.error('tv-market failed', ticker, tf, error)
    return new Response(JSON.stringify({ error: 'upstream_unreachable' }), { status: 502, headers: base })
  }
})
