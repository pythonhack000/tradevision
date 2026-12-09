// Public Binance spot candles, saved once as gzipped CSV in backtest/data so every run reads the same bars.
// `--refresh` downloads them again from Binance's public market-data API (no account, no key).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gunzipSync, gzipSync } from 'node:zlib'
import { join } from 'node:path'
import type { CandleData } from '../types'

const API = 'https://data-api.binance.vision/api/v3/klines'
const PAGE = 1000
const SECONDS: Record<string, number> = { '1h': 3600, '4h': 14400 }

export type Series = { symbol: string; interval: string; candles: CandleData[]; sha256: string }

const fileFor = (dir: string, symbol: string, interval: string) => join(dir, `${symbol}-${interval}.csv.gz`)

function toCsv(candles: readonly CandleData[]): string {
  return ['time,open,high,low,close,volume', ...candles.map((c) => [c.time, c.open, c.high, c.low, c.close, c.volume ?? 0].join(','))].join('\n')
}

function fromCsv(text: string): CandleData[] {
  return text.trim().split('\n').slice(1).map((line) => {
    const [time, open, high, low, close, volume] = line.split(',').map(Number)
    return { time, open, high, low, close, volume }
  })
}

async function download(symbol: string, interval: string, from: Date, to: Date): Promise<CandleData[]> {
  const out: CandleData[] = []
  let start = from.getTime()
  const end = to.getTime()
  while (start < end) {
    const url = `${API}?symbol=${symbol}&interval=${interval}&startTime=${start}&endTime=${end - 1}&limit=${PAGE}`
    const res = await fetch(url)
    if (!res.ok) throw new Error(`Binance ${symbol} ${interval}: HTTP ${res.status}`)
    const rows = (await res.json()) as unknown[][]
    if (!rows.length) break
    for (const r of rows) out.push({ time: Number(r[0]) / 1000, open: Number(r[1]), high: Number(r[2]), low: Number(r[3]), close: Number(r[4]), volume: Number(r[5]) })
    start = Number(rows[rows.length - 1][0]) + SECONDS[interval] * 1000
  }
  return out
}

/** Checks that bars are evenly spaced and sane, so a hole in the data cannot pass for a market move. */
export function checkSeries(candles: readonly CandleData[], interval: string): string[] {
  const step = SECONDS[interval]
  const problems: string[] = []
  candles.forEach((c, i) => {
    if (!(c.low <= Math.min(c.open, c.close) && c.high >= Math.max(c.open, c.close) && c.low > 0)) problems.push(`bad bar at ${c.time}`)
    if (i > 0 && c.time - candles[i - 1].time !== step) problems.push(`gap before ${c.time}`)
  })
  return problems
}

export async function loadSeries(dir: string, symbol: string, interval: string, from: Date, to: Date, refresh: boolean): Promise<Series> {
  const file = fileFor(dir, symbol, interval)
  if (refresh || !existsSync(file)) {
    mkdirSync(dir, { recursive: true })
    writeFileSync(file, gzipSync(toCsv(await download(symbol, interval, from, to))))
  }
  const raw = gunzipSync(readFileSync(file)).toString('utf8')
  return { symbol, interval, candles: fromCsv(raw), sha256: createHash('sha256').update(raw).digest('hex') }
}
