// Stocks, metals, oil and forex: real candles from Yahoo Finance through the tv-market function.
// Crypto stays on Binance. App symbols map to Yahoo tickers here.
import { tr } from '../utils/i18n'
import type { CandleData, SymbolInfo, Timeframe } from '../types'

const MARKET_URL = import.meta.env.VITE_TV_MARKET_URL ?? 'https://fzxsjayanbuteheazmxe.supabase.co/functions/v1/tv-market'
/** Yahoo quotes are delayed anyway; refresh the last candle this often. */
export const MARKET_POLL_MS = 30_000

export const MARKET_SYMBOLS: readonly (SymbolInfo & { ticker: string })[] = [
  { symbol: 'XAUUSD', name: tr('Золото'), exchange: 'COMEX', type: 'futures', ticker: 'GC=F' },
  { symbol: 'XAGUSD', name: tr('Серебро'), exchange: 'COMEX', type: 'futures', ticker: 'SI=F' },
  { symbol: 'USOIL', name: tr('Нефть WTI'), exchange: 'NYMEX', type: 'futures', ticker: 'CL=F' },
  { symbol: 'SPX', name: 'S&P 500', exchange: 'Index', type: 'stock', ticker: '^GSPC' },
  { symbol: 'NDX', name: 'Nasdaq 100', exchange: 'Index', type: 'stock', ticker: '^NDX' },
  { symbol: 'AAPL', name: 'Apple', exchange: 'NASDAQ', type: 'stock', ticker: 'AAPL' },
  { symbol: 'NVDA', name: 'NVIDIA', exchange: 'NASDAQ', type: 'stock', ticker: 'NVDA' },
  { symbol: 'TSLA', name: 'Tesla', exchange: 'NASDAQ', type: 'stock', ticker: 'TSLA' },
  { symbol: 'MSFT', name: 'Microsoft', exchange: 'NASDAQ', type: 'stock', ticker: 'MSFT' },
  { symbol: 'AMZN', name: 'Amazon', exchange: 'NASDAQ', type: 'stock', ticker: 'AMZN' },
  { symbol: 'GOOGL', name: 'Alphabet', exchange: 'NASDAQ', type: 'stock', ticker: 'GOOGL' },
  { symbol: 'META', name: 'Meta', exchange: 'NASDAQ', type: 'stock', ticker: 'META' },
  { symbol: 'EURUSD', name: tr('Евро / Доллар'), exchange: 'Forex', type: 'forex', ticker: 'EURUSD=X' },
  { symbol: 'GBPUSD', name: tr('Фунт / Доллар'), exchange: 'Forex', type: 'forex', ticker: 'GBPUSD=X' },
  { symbol: 'USDJPY', name: tr('Доллар / Иена'), exchange: 'Forex', type: 'forex', ticker: 'JPY=X' },
]

/** Yahoo ticker for an app symbol, or null for crypto (served by Binance). */
export function marketTicker(symbol: string): string | null {
  return MARKET_SYMBOLS.find((m) => m.symbol === symbol.toUpperCase())?.ticker ?? null
}

/** One page of candles, oldest first; `before` pages back through history. */
export async function fetchMarketCandles(ticker: string, timeframe: Timeframe, before?: number): Promise<CandleData[]> {
  const params = new URLSearchParams({ ticker, tf: timeframe, ...(before ? { before: String(Math.floor(before)) } : {}) })
  const res = await fetch(`${MARKET_URL}?${params}`)
  if (!res.ok) throw new Error(`Market data ${res.status}`)
  const body = await res.json() as { candles?: CandleData[] }
  return Array.isArray(body.candles) ? body.candles : []
}

/** Polls the latest page and reports the newest candle, like a slow ticker. Returns a stop function. */
export function pollMarket(ticker: string, timeframe: Timeframe, onUpdate: (candle: CandleData) => void): () => void {
  let isStopped = false
  const tick = async () => {
    try {
      const candles = await fetchMarketCandles(ticker, timeframe)
      const last = candles[candles.length - 1]
      if (!isStopped && last) onUpdate(last)
    } catch (error) {
      console.warn('Market quote not refreshed', error)
    }
  }
  const timer = setInterval(() => void tick(), MARKET_POLL_MS)
  return () => {
    isStopped = true
    clearInterval(timer)
  }
}
