import { describe, expect, it } from 'vitest'
import { buildDrawing, hasPoints, PROJECTION_BARS } from './drawings'

const candles = Array.from({ length: 40 }, (_, i) => ({ time: 1_000 + i * 60, open: 100, high: 101, low: 99, close: 100, volume: 1 }))

describe('scenario path', () => {
  it('fits the whole projection into the empty space right of the last candle', () => {
    const d = buildDrawing({ type: 'PATH', prices: [100, 95, 105, 98, 110, 120], label: 'цель' }, candles)
    const last = candles[candles.length - 1].time
    const end = d?.points?.[d.points.length - 1]
    expect(end && (end.time - last) / 60).toBeLessThanOrEqual(PROJECTION_BARS)
    expect(d?.points?.[0].time).toBe(last)
  })

  it('draws the projection thicker than other AI lines', () => {
    const d = buildDrawing({ type: 'PATH', prices: [100, 110] }, candles)
    expect(d?.style.lineWidth).toBeGreaterThan(2)
  })
})

describe('hasPoints', () => {
  it('is true for shapes kept as a point list, so their handles move the points themselves', () => {
    const path = buildDrawing({ type: 'PATH', prices: [100, 110] }, candles)!
    const level = buildDrawing({ type: 'HORIZONTAL', value: 100 }, candles)!
    expect(hasPoints(path)).toBe(true)
    expect(hasPoints({ ...level, tool: 'brush' })).toBe(true)
    expect(hasPoints(level)).toBe(false)
  })
})
