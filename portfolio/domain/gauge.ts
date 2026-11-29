/** Angles for a speedometer-style allocation gauge: a 270° arc open at the bottom. */

export const GAUGE_START_DEG = 135
export const GAUGE_SWEEP_DEG = 270
/** Gap between neighbouring segments. */
const GAP_DEG = 3
/** A tiny slice still gets this much arc so it can be seen and hovered; its real share is shown as text. */
const MIN_SEGMENT_DEG = 9

export type Segment<T> = { item: T; start: number; end: number }

export function gaugeSegments<T>(items: readonly T[], value: (item: T) => number): Segment<T>[] {
  const pool = items.filter((i) => value(i) > 0).sort((a, b) => value(b) - value(a))
  if (pool.length === 0) return []
  const usable = GAUGE_SWEEP_DEG - GAP_DEG * (pool.length - 1)
  const total = pool.reduce((s, i) => s + value(i), 0)
  const raw = pool.map((i) => (value(i) / total) * usable)
  // Lift tiny slices to the minimum and take that arc from the big ones, in proportion.
  const lifted = raw.map((d) => Math.max(d, MIN_SEGMENT_DEG))
  const excess = lifted.reduce((s, d) => s + d, 0) - usable
  const bigTotal = raw.filter((d) => d > MIN_SEGMENT_DEG).reduce((s, d) => s + d, 0)
  const sizes = lifted.map((d, i) => (raw[i] > MIN_SEGMENT_DEG && bigTotal > 0 ? d - (excess * d) / bigTotal : d))
  let cursor = GAUGE_START_DEG
  return pool.map((item, i) => {
    const seg = { item, start: cursor, end: cursor + sizes[i] }
    cursor = seg.end + GAP_DEG
    return seg
  })
}

/** SVG path of an arc from `a0` to `a1` degrees (0° = 3 o'clock, clockwise). */
export function arcPath(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const p = (a: number) => {
    const rad = (a * Math.PI) / 180
    return `${(cx + r * Math.cos(rad)).toFixed(2)} ${(cy + r * Math.sin(rad)).toFixed(2)}`
  }
  return `M ${p(a0)} A ${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${p(a1)}`
}
