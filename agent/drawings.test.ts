import { describe, expect, it } from 'vitest'
import { aiPriceRange, buildDrawing, hasPoints, PROJECTION_BARS } from './drawings'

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

describe('aiPriceRange', () => {
  it('spans every price the AI drew so autoscale keeps them on screen', () => {
    const level = buildDrawing({ type: 'HORIZONTAL', value: 55_000, label: 'поддержка' }, candles)!
    const path = buildDrawing({ type: 'PATH', prices: [58_600, 67_000, 55_100] }, candles)!
    expect(aiPriceRange([level, path])).toEqual({ min: 55_000, max: 67_000 })
  })

  it('ignores the user own drawings and returns null when the AI drew nothing', () => {
    const mine = { ...buildDrawing({ type: 'HORIZONTAL', value: 1 }, candles)!, id: 'manual_1' }
    expect(aiPriceRange([mine])).toBeNull()
  })

  it('includes stop and take of an AI position', () => {
    const signal = buildDrawing({ type: 'SIGNAL', side: 'long', entry: 100, stopLoss: 90, takeProfit: 130 }, candles)!
    expect(aiPriceRange([signal])).toEqual({ min: 90, max: 130 })
  })
})
