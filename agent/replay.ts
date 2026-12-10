// Bar replay, like TradingView: cut the chart at a past candle, let Lilith analyse only what was
// known then, play the future forward and judge her projection against what really happened.
import { create } from 'zustand'
import type { CandleData } from '../types'

export const REPLAY_SPEEDS = [1, 3, 10] as const
export type ReplaySpeed = (typeof REPLAY_SPEEDS)[number]
/** At 1x one candle appears per this many ms. */
export const REPLAY_STEP_MS = 1000

type ReplayStore = {
  /** 'aiming': the replay is on and the next chart click sets the student's target. */
  mode: 'off' | 'picking' | 'on' | 'aiming'
  cutTime: number | null
  /** Where the round started; the student may only aim before any hidden candle is shown. */
  startCut: number | null
  studentTarget: number | null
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
  startAiming: () => void
  aim: (price: number) => void
}

export const useReplay = create<ReplayStore>((set) => ({
  mode: 'off',
  cutTime: null,
  startCut: null,
  studentTarget: null,
  startedAt: 0,
  isPlaying: false,
  speed: 1,
  startPicking: () => set({ mode: 'picking', isPlaying: false }),
  pick: (time) => set({ mode: 'on', cutTime: time, startCut: time, studentTarget: null, startedAt: Date.now(), isPlaying: false }),
  stop: () => set({ mode: 'off', cutTime: null, startCut: null, studentTarget: null, isPlaying: false }),
  setPlaying: (isPlaying) => set({ isPlaying }),
  setSpeed: (speed) => set({ speed }),
  setCut: (time) => set({ cutTime: time }),
  startAiming: () => set((s) => (s.mode === 'on' && s.cutTime === s.startCut ? { mode: 'aiming', isPlaying: false } : {})),
  aim: (price) => set((s) => (s.mode === 'aiming' ? { mode: 'on', studentTarget: price } : {})),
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

/** Time of the candle before the cut, or null at the start of the history. */
export function previousCandleTime(candles: readonly CandleData[], cutTime: number): number | null {
  return candles.filter((c) => c.time < cutTime).at(-1)?.time ?? null
}

/** The candle time closest to a clicked time, so a pick always lands on a real candle. */
export function snapToCandle(candles: readonly CandleData[], time: number): number | null {
  if (!candles.length) return null
  return candles.reduce((best, c) => (Math.abs(c.time - time) < Math.abs(best.time - time) ? c : best)).time
}

export type Verdict =
  | { status: 'pending'; target: number; barsLeft: number }
  | { status: 'hit'; target: number; bars: number }
  | { status: 'miss'; target: number; reached: number; reason: 'stopped' | 'time'; stopLevel: number }

/** The drawn path spans a few bars for looks; the real deadline gives the move this many times longer. */
export const HORIZON_MULTIPLIER = 3

/**
 * Judges a projection (first point = price at the cut, last = target) against the candles that
 * followed, the way a trader would: a hit when price reaches the target before it moves as far the
 * other way (the scenario's natural stop), a miss when it hits that stop first, or when neither
 * happens within HORIZON_MULTIPLIER times the projection's span. `reached` is the best price in the
 * projected direction.
 */
export function judgeProjection(points: readonly { time: number; price: number }[], after: readonly CandleData[], barSeconds: number): Verdict | null {
  if (points.length < 2) return null
  const start = points[0]
  const end = points[points.length - 1]
  const isUp = end.price >= start.price
  const distance = Math.abs(end.price - start.price)
  const stopLevel = isUp ? start.price - distance : start.price + distance
  const deadline = start.time + (end.time - start.time) * HORIZON_MULTIPLIER
  const future = after.filter((c) => c.time > start.time && c.time <= deadline)
  let reached = start.price
  for (let i = 0; i < future.length; i += 1) {
    const c = future[i]
    const isHit = isUp ? c.high >= end.price : c.low <= end.price
    const isStopped = isUp ? c.low <= stopLevel : c.high >= stopLevel
    // One candle touching both: count it against the forecast, the stricter reading.
    if (isStopped) return { status: 'miss', target: end.price, reached, reason: 'stopped', stopLevel }
    if (isHit) return { status: 'hit', target: end.price, bars: i + 1 }
    reached = isUp ? Math.max(reached, c.high) : Math.min(reached, c.low)
  }
  const lastSeen = after.filter((c) => c.time > start.time).at(-1)?.time ?? start.time
  if (lastSeen >= deadline) return { status: 'miss', target: end.price, reached, reason: 'time', stopLevel }
  return { status: 'pending', target: end.price, barsLeft: Math.max(1, Math.round((deadline - lastSeen) / barSeconds)) }
}
