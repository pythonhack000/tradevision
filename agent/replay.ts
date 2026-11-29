// Bar replay, like TradingView: cut the chart at a past candle, let Lilith analyse only what was
// known then, play the future forward and judge her projection against what really happened.
import { create } from 'zustand'
import type { CandleData } from '../types'

export const REPLAY_SPEEDS = [1, 3, 10] as const
export type ReplaySpeed = (typeof REPLAY_SPEEDS)[number]
/** At 1x one candle appears per this many ms. */
export const REPLAY_STEP_MS = 1000

type ReplayStore = {
  mode: 'off' | 'picking' | 'on'
  cutTime: number | null
  /** When the replay began, so only projections drawn during it are judged. */
  startedAt: number
  isPlaying: boolean
  speed: ReplaySpeed
  startPicking: () => void
  pick: (time: number) => void
  stop: () => void
  setPlaying: (isPlaying: boolean) => void
  setSpeed: (speed: ReplaySpeed) => void
  setCut: (time: number) => void
}

export const useReplay = create<ReplayStore>((set) => ({
  mode: 'off',
  cutTime: null,
  startedAt: 0,
  isPlaying: false,
  speed: 1,
  startPicking: () => set({ mode: 'picking', isPlaying: false }),
  pick: (time) => set({ mode: 'on', cutTime: time, startedAt: Date.now(), isPlaying: false }),
  stop: () => set({ mode: 'off', cutTime: null, isPlaying: false }),
  setPlaying: (isPlaying) => set({ isPlaying }),
  setSpeed: (speed) => set({ speed }),
  setCut: (time) => set({ cutTime: time }),
}))

/** The candles known at the cut: everything up to and including it. */
export function cutCandles(candles: readonly CandleData[], cutTime: number | null): CandleData[] {
  if (cutTime === null) return [...candles]
  return candles.filter((c) => c.time <= cutTime)
}

/** Time of the candle after the cut, or null when the replay has caught up with the present. */
export function nextCandleTime(candles: readonly CandleData[], cutTime: number): number | null {
  return candles.find((c) => c.time > cutTime)?.time ?? null
}

/** The candle time closest to a clicked time, so a pick always lands on a real candle. */
export function snapToCandle(candles: readonly CandleData[], time: number): number | null {
  if (!candles.length) return null
  return candles.reduce((best, c) => (Math.abs(c.time - time) < Math.abs(best.time - time) ? c : best)).time
}

export type Verdict =
  | { status: 'pending'; target: number; barsLeft: number }
  | { status: 'hit'; target: number; bars: number }
  | { status: 'miss'; target: number; reached: number }

/**
 * Judges a projection (first point = price at the cut, last = target) against the candles that
 * followed: a hit when price touches the target by the projection's end time, a miss when that time
 * passes without it. `reached` is how far price got in the projected direction.
 */
export function judgeProjection(points: readonly { time: number; price: number }[], after: readonly CandleData[], barSeconds: number): Verdict | null {
  if (points.length < 2) return null
  const start = points[0]
  const end = points[points.length - 1]
  const isUp = end.price >= start.price
  const future = after.filter((c) => c.time > start.time)
  const horizon = future.filter((c) => c.time <= end.time)
  const hitIndex = horizon.findIndex((c) => (isUp ? c.high >= end.price : c.low <= end.price))
  if (hitIndex >= 0) return { status: 'hit', target: end.price, bars: hitIndex + 1 }
  const lastSeen = future[future.length - 1]?.time ?? start.time
  if (lastSeen >= end.time) {
    const extremes = horizon.map((c) => (isUp ? c.high : c.low))
    const reached = extremes.length ? (isUp ? Math.max(...extremes) : Math.min(...extremes)) : start.price
    return { status: 'miss', target: end.price, reached }
  }
  return { status: 'pending', target: end.price, barsLeft: Math.max(1, Math.round((end.time - lastSeen) / barSeconds)) }
}
