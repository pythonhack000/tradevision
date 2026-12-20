// Older-history paging for the chart: Binance kline parsing and merging new pages in front.
import type { CandleData } from '../types'
import { BINANCE_API } from './binance'

/** Binance returns at most this many klines per request. */
export const KLINES_PAGE = 1000

/** Binance format: [openTime ms, open, high, low, close, volume, ...]. Bad rows are dropped. */
export function parseKlines(raw: unknown): CandleData[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((row) => {
    if (!Array.isArray(row) || row.length < 6) return []
    const [time, open, high, low, close, volume] = [Number(row[0]) / 1000, ...row.slice(1, 6).map(Number)]
    return [time, open, high, low, close, volume].every(Number.isFinite) ? [{ time, open, high, low, close, volume }] : []
  })
}

/** Puts an older page before the loaded candles: sorted, no duplicate times, the loaded ones win. */
export function mergeOlder(older: readonly CandleData[], loaded: readonly CandleData[]): CandleData[] {
  const firstLoaded = loaded[0]?.time ?? Infinity
  const before = [...older].filter((c) => c.time < firstLoaded).sort((a, b) => a.time - b.time)
  const unique = before.filter((c, i) => i === 0 || c.time !== before[i - 1].time)
  return [...unique, ...loaded]
}

/** How many candles a merge added in front, so the chart can keep the same bars in view. */
export function prependedCount(previousFirst: number | undefined, next: readonly CandleData[]): number {
  if (previousFirst === undefined) return 0
  const index = next.findIndex((c) => c.time === previousFirst)
  return index > 0 ? index : 0
}

export async function fetchOlderCandles(binanceSymbol: string, interval: string, beforeTime: number, signal?: AbortSignal): Promise<CandleData[]> {
  const endTime = Math.floor(beforeTime * 1000) - 1
  const res = await fetch(`${BINANCE_API}/klines?symbol=${binanceSymbol}&interval=${interval}&limit=${KLINES_PAGE}&endTime=${endTime}`, { signal })
  if (!res.ok) throw new Error(`Binance API Error: ${res.status}`)
  return parseKlines(await res.json())
}
