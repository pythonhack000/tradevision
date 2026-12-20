// What really happened to a call: did price reach the entry, and then the first target or the stop?
import type { CandleData } from '../types'
import type { Signal, Side } from './parse'

/** Futures taker fee plus slippage, per side, as a share of the position. */
export const COST_PER_SIDE = 0.001
/** An entry not reached this soon after the post counts as never filled. */
export const ENTRY_WAIT_S = 24 * 3600
/** A call with neither target nor stop after this long is closed at the market. */
export const HOLD_S = 7 * 24 * 3600

export type Outcome = {
  status: 'win' | 'loss' | 'timeout' | 'open' | 'unfilled' | 'unclear'
  /** True when the exchange would have closed the position before the channel's own stop. */
  isLiquidated: boolean
  entryAt: number | null
  entry: number | null
  exitAt: number | null
  exit: number | null
}

/** One trade in plain numbers, after the entry is known. */
export type Trade = { side: Side; entry: number; target: number; stop: number | null }

/** Price at which a position with this leverage is gone. Maintenance margin would only make it nearer. */
export const liquidationPrice = (side: Side, entry: number, leverage: number) =>
  side === 'long' ? entry * (1 - 1 / leverage) : entry * (1 + 1 / leverage)

/** The exit that really protects the trade: the stop, or the liquidation when that comes first. */
export function realStop(signal: Pick<Signal, 'side' | 'stop' | 'leverage'>, entry: number): { price: number | null; isLiquidation: boolean } {
  const liquidation = signal.leverage && signal.leverage > 1 ? liquidationPrice(signal.side, entry, signal.leverage) : null
  if (liquidation === null) return { price: signal.stop, isLiquidation: false }
  const isFirst = signal.stop === null || (signal.side === 'long' ? liquidation > signal.stop : liquidation < signal.stop)
  return isFirst ? { price: liquidation, isLiquidation: true } : { price: signal.stop, isLiquidation: false }
}

export type Settled = { index: number; result: 'win' | 'loss' | 'both' } | null

/** The first candle that touches the target or the stop. 'both' when one candle holds the two of them. */
export function settle(candles: readonly CandleData[], from: number, until: number, trade: Trade): Settled {
  const isLong = trade.side === 'long'
  for (let i = from; i < until; i += 1) {
    const c = candles[i]
    const isHit = isLong ? c.high >= trade.target : c.low <= trade.target
    const isStopped = trade.stop !== null && (isLong ? c.low <= trade.stop : c.high >= trade.stop)
    if (isHit || isStopped) return { index: i, result: isHit && isStopped ? 'both' : isHit ? 'win' : 'loss' }
  }
  return null
}

/** Fill inside the entry zone: at the open when price is already there, else at the edge it touches first. */
function fill(c: CandleData, zone: { low: number; high: number } | null): number | null {
  if (!zone) return c.open
  if (c.high < zone.low || c.low > zone.high) return null
  return Math.min(zone.high, Math.max(zone.low, c.open))
}

const none = { isLiquidated: false, entryAt: null, entry: null, exitAt: null, exit: null }

/**
 * Grades a call on candles that start at or after the post. The first target counts as a win, which is the
 * kindest reading and the one channels use themselves.
 */
export function gradeSignal(signal: Signal, candles: readonly CandleData[], postedAt: number): Outcome {
  const target = signal.targets[0]
  const isLong = signal.side === 'long'
  const first = candles.findIndex((c) => c.time >= postedAt)
  if (first < 0) return { status: 'open', ...none }
  let at = -1
  let entry = 0
  for (let i = first; i < candles.length && candles[i].time < postedAt + ENTRY_WAIT_S; i += 1) {
    const price = fill(candles[i], signal.entry)
    if (price !== null && (isLong ? price < target : price > target)) { at = i; entry = price; break }
    // The move happened without an entry: nobody could have taken this trade.
    if (isLong ? candles[i].high >= target : candles[i].low <= target) return { status: 'unfilled', ...none }
  }
  if (at < 0) return { status: candles[candles.length - 1].time < postedAt + ENTRY_WAIT_S ? 'open' : 'unfilled', ...none }
  const protection = realStop(signal, entry)
  const deadline = candles[at].time + HOLD_S
  const past = candles.findIndex((c) => c.time >= deadline)
  const until = past < 0 ? candles.length : past
  const filled = { entryAt: candles[at].time, entry }
  const done = settle(candles, at, until, { side: signal.side, entry, target, stop: protection.price })
  if (done?.result === 'both') return { status: 'unclear', isLiquidated: false, ...filled, exitAt: candles[done.index].time, exit: null }
  if (done) {
    const isWin = done.result === 'win'
    return { status: isWin ? 'win' : 'loss', isLiquidated: !isWin && protection.isLiquidation, ...filled, exitAt: candles[done.index].time, exit: isWin ? target : protection.price }
  }
  if (past < 0) return { status: 'open', isLiquidated: false, ...filled, exitAt: null, exit: null }
  return { status: 'timeout', isLiquidated: false, ...filled, exitAt: candles[until - 1].time, exit: candles[until - 1].close }
}

/** Return on the money put into the trade, after costs: never worse than losing all of it. */
export function netReturn(side: Side, entry: number, exit: number, leverage: number): number {
  const move = side === 'long' ? exit / entry - 1 : 1 - exit / entry
  return Math.max(-1, (move - 2 * COST_PER_SIDE) * leverage)
}
