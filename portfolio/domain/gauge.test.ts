import { describe, expect, it } from 'vitest'
import { GAUGE_START_DEG, GAUGE_SWEEP_DEG, gaugeSegments } from './gauge'

const v = (n: number) => n

describe('gaugeSegments', () => {
  it('fills the 270° arc in value order with gaps between segments', () => {
    const segs = gaugeSegments([25, 75], v)
    expect(segs.map((s) => s.item)).toEqual([75, 25])
    expect(segs[0].start).toBe(GAUGE_START_DEG)
    expect(segs[1].end).toBeCloseTo(GAUGE_START_DEG + GAUGE_SWEEP_DEG)
    expect(segs[0].end - segs[0].start).toBeCloseTo(3 * (segs[1].end - segs[1].start))
  })

  it('keeps a 1% slice visible without breaking the arc length', () => {
    const segs = gaugeSegments([99, 1], v)
    expect(segs[1].end - segs[1].start).toBeGreaterThanOrEqual(9 - 1e-9)
    expect(segs[1].end).toBeCloseTo(GAUGE_START_DEG + GAUGE_SWEEP_DEG)
  })

  it('is empty without positive values', () => {
    expect(gaugeSegments([0, -1], v)).toEqual([])
  })
})
