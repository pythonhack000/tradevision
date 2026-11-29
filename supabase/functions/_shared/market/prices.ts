// Latest prices for the minute checker: crypto from Binance, everything else from Yahoo Finance.

/** Public market-data mirror of Binance; no API key, fewer regional blocks than the main host. */
const BINANCE_TICKER_URL = 'https://data-api.binance.vision/api/v3/ticker/price'
const YAHOO_CHART_URL = 'https://query1.finance.yahoo.com/v8/finance/chart'
const UPSTREAM_TIMEOUT_MS = 8_000

/**
 * App symbols that are not crypto, with their Yahoo tickers. Keep in step with MARKET_SYMBOLS in
 * services/markets.ts (the browser list); anything not here is treated as a Binance pair.
 */
export const MARKET_TICKERS: Readonly<Record<string, string>> = {
  XAUUSD: 'GC=F', XAGUSD: 'SI=F', USOIL: 'CL=F', SPX: '^GSPC', NDX: '^NDX',
  AAPL: 'AAPL', NVDA: 'NVDA', TSLA: 'TSLA', MSFT: 'MSFT', AMZN: 'AMZN', GOOGL: 'GOOGL', META: 'META',
  EURUSD: 'EURUSD=X', GBPUSD: 'GBPUSD=X', USDJPY: 'JPY=X',
}

export function exchangeSymbol(symbol: string): string {
  if (symbol.endsWith('USDT')) return symbol
  if (symbol.endsWith('USD')) return `${symbol.slice(0, -3)}USDT`
  return `${symbol}USDT`
}

async function binancePrices(symbols: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  if (!symbols.length) return out
  const bySource = new Map(symbols.map((s) => [exchangeSymbol(s), s]))
  // One bad symbol fails a batch request, so fall back to one request per symbol.
  const res = await fetch(`${BINANCE_TICKER_URL}?symbols=${encodeURIComponent(JSON.stringify([...bySource.keys()]))}`, { signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) })
  if (res.ok) {
    for (const r of await res.json() as { symbol: string; price: string }[]) {
      const own = bySource.get(r.symbol)
      if (own && Number(r.price) > 0) out.set(own, Number(r.price))
    }
    return out
  }
  await Promise.all([...bySource].map(async ([source, own]) => {
    const one = await fetch(`${BINANCE_TICKER_URL}?symbol=${source}`, { signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) }).catch(() => null)
    if (!one?.ok) return
    const { price } = await one.json() as { price: string }
    if (Number(price) > 0) out.set(own, Number(price))
  }))
  return out
}

async function yahooPrice(ticker: string): Promise<number | null> {
  try {
    const res = await fetch(`${YAHOO_CHART_URL}/${encodeURIComponent(ticker)}?interval=1m&range=1d`, {
      headers: { 'User-Agent': 'Mozilla/5.0 tradeboard' }, signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    })
    if (!res.ok) return null
    const body = await res.json() as { chart?: { result?: { meta?: { regularMarketPrice?: number } }[] } }
    const price = body.chart?.result?.[0]?.meta?.regularMarketPrice
    return typeof price === 'number' && price > 0 ? price : null
  } catch {
    return null
  }
}

export async function fetchPrices(symbols: readonly string[]): Promise<Map<string, number>> {
  const unique = [...new Set(symbols)]
  const markets = unique.filter((s) => MARKET_TICKERS[s])
  const crypto = unique.filter((s) => !MARKET_TICKERS[s])
  const [fromBinance, fromYahoo] = await Promise.all([
    binancePrices(crypto).catch((error) => { console.warn('Binance prices failed', error); return new Map<string, number>() }),
    Promise.all(markets.map(async (s) => [s, await yahooPrice(MARKET_TICKERS[s])] as const)),
  ])
  for (const [symbol, price] of fromYahoo) if (price) fromBinance.set(symbol, price)
  return fromBinance
}
