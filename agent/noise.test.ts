import { describe, expect, it } from 'vitest'
import type { CandleData } from '../types'
import { atr, atrMultiple, isWithinNoise, NOISE_NOTE } from './noise'
import { buildDrawing } from './drawings'

/** Bars with a true range of exactly 2: high - low = 2 and no gaps. */
const bars = (n: number): CandleData[] => Array.from({ length: n }, (_, i) => ({ time: i * 60, open: 100, high: 101, low: 99, close: 100 }))

describe('noise', () => {
  it('atr averages the true range of the last 14 bars', () => {
    expect(atr(bars(30))).toBe(2)
  })

  it('counts a gap from the previous close in the true range', () => {
    const candles = [...bars(15), { time: 15 * 60, open: 110, high: 111, low: 109, close: 110 }]
    expect(atr(candles)).toBeCloseTo((13 * 2 + 11) / 14, 10)
  })

  it('measures a target in ATRs and flags one inside a candle', () => {
    expect(atrMultiple(bars(30), 100, 101)).toBe(0.5)
    expect(isWithinNoise(bars(30), 100, 101)).toBe(true)
    expect(isWithinNoise(bars(30), 100, 103)).toBe(false)
  })

  it('does not flag anything when there is no range to measure', () => {
    expect(isWithinNoise(bars(1), 100, 100.1)).toBe(false)
  })

  it('cites the backtest number in the note', () => {
    expect(NOISE_NOTE).toContain('49%')
  })
})

describe('scenario path drawing', () => {
  it('marks a target inside one candle as within noise', () => {
    const d = buildDrawing({ type: 'PATH', prices: [100, 100.5, 101], label: 'вверх' }, bars(30))
    expect(d?.withinNoise).toBe(true)
  })

  it('leaves a far target unmarked', () => {
    const d = buildDrawing({ type: 'PATH', prices: [100, 102, 105], label: 'вверх' }, bars(30))
    expect(d?.withinNoise).toBe(false)
  })
})
