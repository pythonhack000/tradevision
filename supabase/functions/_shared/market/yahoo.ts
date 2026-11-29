// Stocks, metals, oil and forex candles from Yahoo Finance's public chart API, which has no CORS,
// so the browser asks this function instead. Pure helpers here; the handler lives in tv-market.

export type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number }
export type Timeframe = '1m' | '5m' | '15m' | '1H' | '4H' | '1D'

const DAY = 86_400

/**
 * Yahoo interval and how far back one page reaches. Yahoo keeps 1m for ~30 days, 5m/15m for 60 and
 * 1h for 730; past that a page comes back empty and the chart stops asking. 4H is built from 1h.
 */
export const PAGES: Record<Timeframe, { interval: string; span: number; bucket?: number }> = {
  '1m': { interval: '1m', span: 5 * DAY },
  '5m': { interval: '5m', span: 25 * DAY },
  '15m': { interval: '15m', span: 25 * DAY },
  '1H': { interval: '60m', span: 180 * DAY },
  '4H': { interval: '60m', span: 360 * DAY, bucket: 4 * 3600 },
  '1D': { interval: '1d', span: 8 * 365 * DAY },
}

export const TIMEFRAMES = Object.keys(PAGES) as Timeframe[]
/** Tickers Yahoo knows: letters, digits, dot, dash, caret and the =X / =F suffixes. */
export const TICKER = /^[A-Z0-9.^-]{1,12}(=[XF])?$/

export function pageWindow(tf: Timeframe, before: number | null, now: number): { period1: number; period2: number } {
  const period2 = Math.floor(before ?? now)
  return { period1: period2 - PAGES[tf].span, period2 }
}

type YahooChart = {
  chart?: {
    result?: { timestamp?: number[]; indicators?: { quote?: { open?: (number | null)[]; high?: (number | null)[]; low?: (number | null)[]; close?: (number | null)[]; volume?: (number | null)[] }[] } }[] | null
    error?: unknown
  }
}

/** Yahoo's column arrays to candles; bars with any missing price (halts, holidays) are skipped. */
export function parseYahooChart(raw: unknown): Candle[] {
  const result = (raw as YahooChart)?.chart?.result?.[0]
  const times = result?.timestamp ?? []
  const q = result?.indicators?.quote?.[0]
  if (!q) return []
  const out: Candle[] = []
  times.forEach((time, i) => {
    const [open, high, low, close] = [q.open?.[i], q.high?.[i], q.low?.[i], q.close?.[i]]
    if ([open, high, low, close].every((v) => typeof v === 'number' && Number.isFinite(v))) {
      out.push({ time, open: open!, high: high!, low: low!, close: close!, volume: q.volume?.[i] ?? 0 })
    }
  })
  return out
}

/** Merges candles into fixed buckets (e.g. 1h into 4h): first open, extreme high/low, last close. */
export function aggregate(candles: readonly Candle[], bucket: number): Candle[] {
  const out: Candle[] = []
  for (const c of candles) {
    const time = Math.floor(c.time / bucket) * bucket
    const last = out[out.length - 1]
    if (last && last.time === time) {
      out[out.length - 1] = { ...last, high: Math.max(last.high, c.high), low: Math.min(last.low, c.low), close: c.close, volume: last.volume + c.volume }
    } else {
      out.push({ ...c, time })
    }
  }
  return out
}
