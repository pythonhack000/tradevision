// The control group: the same trade (same coin, side, distances) opened at ordinary moments before the post.
// A channel is only worth something if it beats that.
import type { CandleData } from '../types'
import { settle } from './grade'
import type { Side } from './parse'

/** Distances from the entry as shares of price, both positive. */
export type Shape = { side: Side; toTarget: number; toStop: number | null }

/** Fewer control trades than this say nothing. */
export const MIN_CONTROLS = 30

export type Control = { rate: number; trades: number }

/**
 * How often `shape` wins when opened every `step` candles, each given `hold` candles to finish. A candle that
 * touches both ends is half a win: it can be read either way.
 */
export function controlRate(candles: readonly CandleData[], shape: Shape, hold: number, step: number): Control | null {
  let wins = 0
  let trades = 0
  for (let i = 0; i + hold <= candles.length; i += step) {
    const entry = candles[i].open
    const up = shape.side === 'long' ? 1 : -1
    const target = entry * (1 + up * shape.toTarget)
    const stop = shape.toStop === null ? null : entry * (1 - up * shape.toStop)
    const done = settle(candles, i, i + hold, { side: shape.side, entry, target, stop })
    wins += done?.result === 'win' ? 1 : done?.result === 'both' ? 0.5 : 0
    trades += 1
  }
  return trades >= MIN_CONTROLS ? { rate: wins / trades, trades } : null
}

/** Chance of at least `wins` successes when trial i succeeds with probability rates[i]. Exact. */
export function chanceOfAtLeast(wins: number, rates: readonly number[]): number {
  const spread = rates.reduce<number[]>((dist, p) =>
    [...dist, 0].map((_, k) => (dist[k] ?? 0) * (1 - p) + (dist[k - 1] ?? 0) * p), [1])
  return Math.min(1, spread.slice(wins).reduce((sum, p) => sum + p, 0))
}

/** Win rate at which the trade pays for itself, costs included; above 1 it never does. */
export function breakEvenRate(toTarget: number, toStop: number, costPerSide: number): number {
  return (toStop + 2 * costPerSide) / (toTarget + toStop)
}
