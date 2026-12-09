// The call the app shows a trader, rebuilt bar by bar from what was known at that bar and nothing later.
import type { CandleData } from '../types'
import { plan, type Plan } from '../agent/localBreakdown'
import { PROJECTION_BARS } from '../agent/drawings'
import { HORIZON_MULTIPLIER, judgeProjection, type Verdict } from '../agent/replay'

/** Candles the analyzer sees at each step, like the chart window in the app. */
export const WINDOW = 500
/** Bars a call has to play out: the drawn path times the replay's deadline multiplier. */
export const HORIZON_BARS = PROJECTION_BARS * HORIZON_MULTIPLIER

export type Direction = 'up' | 'down'

export type Call = {
  index: number
  time: number
  trend: Plan['dir']
  dir: Direction
  start: number
  target: number
  /** Distance to the target in average true ranges: below 1 the target sits inside one bar's noise. */
  atrMultiple: number
}

/** ATR period, the usual 14 bars. */
const ATR_BARS = 14

/** Average true range of the last ATR_BARS bars, using only the candles given. */
export function atr(known: readonly CandleData[]): number {
  const bars = known.slice(-(ATR_BARS + 1))
  let sum = 0
  for (let i = 1; i < bars.length; i += 1) {
    const c = bars[i]
    const prev = bars[i - 1].close
    sum += Math.max(c.high - c.low, Math.abs(c.high - prev), Math.abs(c.low - prev))
  }
  return bars.length > 1 ? sum / (bars.length - 1) : 0
}

export type GradedCall = Call & {
  verdict: Extract<Verdict, { status: 'hit' | 'miss' }>
  /** The same call pointed the other way, same distance: the coin-flip control. */
  mirror: Extract<Verdict, { status: 'hit' | 'miss' }>
  /**
   * The bar that settled the call touched both the target and the stop. Bar data cannot tell which came
   * first; the app counts it as a miss, the report keeps it apart instead of calling it either way.
   */
  ambiguous: boolean
}

/** The analyzer's call at bar `index`, from the WINDOW candles up to and including it. */
export function callAt(candles: readonly CandleData[], index: number): Call | null {
  const known = candles.slice(Math.max(0, index - WINDOW + 1), index + 1)
  const p = plan(known)
  if (!p) return null
  const target = p.path.prices[p.path.prices.length - 1]
  if (!Number.isFinite(target) || target === p.price) return null
  const range = atr(known)
  const atrMultiple = range > 0 ? Math.abs(target - p.price) / range : 0
  return { index, time: candles[index].time, trend: p.dir, dir: target > p.price ? 'up' : 'down', start: p.price, target, atrMultiple }
}

/** True when the first bar that reaches the target or the stop reaches both. */
function settledOnBothSides(after: readonly CandleData[], call: Call, stop: number): boolean {
  const isUp = call.dir === 'up'
  for (const c of after) {
    const hit = isUp ? c.high >= call.target : c.low <= call.target
    const stopped = isUp ? c.low <= stop : c.high >= stop
    if (hit || stopped) return hit && stopped
  }
  return false
}

const barSeconds = (candles: readonly CandleData[]) => candles[1].time - candles[0].time

/** Grades a call exactly like the in-app replay does, or returns null while its deadline is still open. */
export function gradeCall(candles: readonly CandleData[], call: Call): GradedCall | null {
  const bar = barSeconds(candles)
  const after = candles.slice(call.index + 1, call.index + 1 + HORIZON_BARS)
  const endTime = call.time + PROJECTION_BARS * bar
  const verdict = judgeProjection([{ time: call.time, price: call.start }, { time: endTime, price: call.target }], after, bar)
  const mirrorTarget = call.start - (call.target - call.start)
  const mirror = judgeProjection([{ time: call.time, price: call.start }, { time: endTime, price: mirrorTarget }], after, bar)
  if (!verdict || !mirror || verdict.status === 'pending' || mirror.status === 'pending') return null
  return { ...call, verdict, mirror, ambiguous: settledOnBothSides(after, call, mirrorTarget) }
}

/**
 * Calls on non-overlapping windows: one every HORIZON_BARS, so no two graded calls share a candle and
 * the hit counts are independent enough for a plain binomial test.
 */
export function walkForward(candles: readonly CandleData[], warmup: number = WINDOW): GradedCall[] {
  const out: GradedCall[] = []
  for (let i = warmup - 1; i < candles.length - 1; i += HORIZON_BARS) {
    const call = callAt(candles, i)
    const graded = call && gradeCall(candles, call)
    if (graded) out.push(graded)
  }
  return out
}
