// Trading the analyzer's calls with real frictions: enter on the next bar's open, pay fees and slippage
// both ways, exit at the target, at the mirrored stop, or at the deadline close. One position at a time.
import type { CandleData } from '../types'
import { HORIZON_BARS, WINDOW, callAt, type Call, type Direction } from './signals'

/** Binance spot taker fee per side. */
export const FEE = 0.001
/** Assumed slippage per side, on top of the fee. */
export const SLIPPAGE = 0.0005

export type Trade = {
  dir: Direction
  entryTime: number
  exitTime: number
  entry: number
  exit: number
  reason: 'target' | 'stop' | 'time'
  /** Net return after fees and slippage, as a fraction of the position. */
  net: number
}

/** `minAtr` skips calls whose target is closer than that many ATRs. */
export type TradeOptions = { longOnly?: boolean; minAtr?: number; fee?: number; slippage?: number }

const grossReturn = (dir: Direction, entry: number, exit: number) => (dir === 'up' ? exit / entry - 1 : entry / exit - 1)

/** Fills a call from the bar after it; null when there is no next bar. */
export function fill(candles: readonly CandleData[], call: Call, opts: TradeOptions = {}): { trade: Trade; exitIndex: number } | null {
  const fee = opts.fee ?? FEE
  const slip = opts.slippage ?? SLIPPAGE
  const first = call.index + 1
  if (first >= candles.length) return null
  const isUp = call.dir === 'up'
  const stop = call.start - (call.target - call.start)
  const last = Math.min(candles.length - 1, call.index + HORIZON_BARS)
  const rawEntry = candles[first].open
  const entry = isUp ? rawEntry * (1 + slip) : rawEntry * (1 - slip)
  let exitRaw = candles[last].close
  let exitIndex = last
  let reason: Trade['reason'] = 'time'
  for (let i = first; i <= last; i += 1) {
    const c = candles[i]
    const stopped = isUp ? c.low <= stop : c.high >= stop
    const hit = isUp ? c.high >= call.target : c.low <= call.target
    // A gap through a level fills at the open, not at the level.
    if (stopped) { exitRaw = i === first && (isUp ? c.open <= stop : c.open >= stop) ? c.open : stop; reason = 'stop'; exitIndex = i; break }
    if (hit) { exitRaw = i === first && (isUp ? c.open >= call.target : c.open <= call.target) ? c.open : call.target; reason = 'target'; exitIndex = i; break }
  }
  const exit = isUp ? exitRaw * (1 - slip) : exitRaw * (1 + slip)
  const net = (1 + grossReturn(call.dir, entry, exit)) * (1 - fee) * (1 - fee) - 1
  return { trade: { dir: call.dir, entryTime: candles[first].time, exitTime: candles[exitIndex].time, entry, exit, reason, net }, exitIndex }
}

/** Every trade the strategy takes, flat between trades, asking the analyzer again on the bar after each exit. */
export function simulate(candles: readonly CandleData[], opts: TradeOptions = {}): Trade[] {
  const trades: Trade[] = []
  let i = WINDOW - 1
  while (i < candles.length - 1) {
    const call = callAt(candles, i)
    if (!call || (opts.longOnly && call.dir !== 'up') || call.atrMultiple < (opts.minAtr ?? 0)) { i += 1; continue }
    const done = fill(candles, call, opts)
    if (!done) break
    trades.push(done.trade)
    i = done.exitIndex + 1
  }
  return trades
}

/** Equity curve from 1.0, compounding each trade's net return. */
export const equityCurve = (trades: readonly Trade[]): number[] =>
  trades.reduce<number[]>((curve, t) => [...curve, curve[curve.length - 1] * (1 + t.net)], [1])

/** Buy at the first tested bar's open and sell at the last close, paying the same frictions once. */
export function buyAndHold(candles: readonly CandleData[], opts: TradeOptions = {}): number {
  const fee = opts.fee ?? FEE
  const slip = opts.slippage ?? SLIPPAGE
  const entry = candles[WINDOW].open * (1 + slip)
  const exit = candles[candles.length - 1].close * (1 - slip)
  return (exit / entry) * (1 - fee) * (1 - fee) - 1
}
