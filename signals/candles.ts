// Binance candles in fixed pages, so calls on the same coin and dates share downloads.
import type { CandleData } from '../types'
import { BINANCE_API } from '../services/binance'
import { KLINES_PAGE, parseKlines } from '../services/history'
import { UnknownCoinError, type LoadCandles } from './check'

const SECONDS = { '15m': 900, '1m': 60 } as const
/** Binance's code for a pair it does not list. */
const INVALID_SYMBOL = -1121

async function fetchPage(coin: string, interval: '15m' | '1m', page: number): Promise<CandleData[]> {
  const span = SECONDS[interval] * KLINES_PAGE
  const params = new URLSearchParams({ symbol: `${coin}USDT`, interval, limit: String(KLINES_PAGE), startTime: String(page * span * 1000), endTime: String((page + 1) * span * 1000 - 1) })
  const res = await fetch(`${BINANCE_API}/klines?${params}`)
  if (res.ok) return parseKlines(await res.json())
  const body = await res.json().catch(() => null) as { code?: number } | null
  if (body?.code === INVALID_SYMBOL) throw new UnknownCoinError(coin)
  throw new Error(`Binance ${coin}: HTTP ${res.status}`)
}

/** A loader that keeps every page it has downloaded. Failed pages are forgotten, so a retry asks again. */
export function candleLoader(): LoadCandles {
  const pages = new Map<string, Promise<CandleData[]>>()
  return async (coin, interval, from, to) => {
    const span = SECONDS[interval] * KLINES_PAGE
    const last = Math.floor(Math.min(to, Date.now() / 1000) / span)
    const first = Math.floor(from / span)
    const wanted = Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => {
      const key = `${coin}|${interval}|${first + i}`
      const page = pages.get(key) ?? fetchPage(coin, interval, first + i)
      pages.set(key, page)
      page.catch(() => pages.delete(key))
      return page
    })
    return (await Promise.all(wanted)).flat().filter((c) => c.time >= from && c.time <= to)
  }
}
