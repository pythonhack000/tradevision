/**
 * Exact time <-> bar-index mapping for freehand strokes.
 * The chart snaps pixel -> time to the nearest bar, which turns a smooth stroke into
 * a staircase; these work with fractional bar indexes instead, and extrapolate past
 * the first and last bar at the average spacing.
 */

/** Time at a fractional bar index. `times` are ascending bar times. */
export function timeAtIndex(index: number, times: readonly number[]): number {
  const n = times.length
  if (n === 0) return 0
  if (n === 1) return times[0]
  const step = (times[n - 1] - times[0]) / (n - 1)
  if (index <= 0) return times[0] + index * step
  if (index >= n - 1) return times[n - 1] + (index - (n - 1)) * step
  const i = Math.floor(index)
  return times[i] + (index - i) * (times[i + 1] - times[i])
}

/** Fractional bar index of a time; inverse of timeAtIndex. */
export function indexAtTime(time: number, times: readonly number[]): number {
  const n = times.length
  if (n === 0) return 0
  if (n === 1) return 0
  const step = (times[n - 1] - times[0]) / (n - 1)
  if (time <= times[0]) return (time - times[0]) / step
  if (time >= times[n - 1]) return n - 1 + (time - times[n - 1]) / step
  let lo = 0
  let hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (times[mid] <= time) lo = mid
    else hi = mid
  }
  const span = times[hi] - times[lo]
  return lo + (span > 0 ? (time - times[lo]) / span : 0)
}
