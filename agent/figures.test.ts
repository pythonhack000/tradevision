import { describe, expect, it } from 'vitest'
import type { CandleData } from '../types'
import { findFigure, findLeg, planTrade, swings } from './figures'

const bars = (n: number, mid: (i: number) => number): CandleData[] => Array.from({ length: n }, (_, i) => {
  const m = mid(i)
  return { time: 1_700_000_000 + i * 3600, open: m, high: m + 0.5, low: m - 0.5, close: m, volume: 1 }
}) as CandleData[]
/** Swings that get smaller and smaller towards 100. */
const triangle = bars(120, (i) => 100 + 20 * (1 - i / 140) * Math.sin((i / 119) * Math.PI * 10))

describe('figures', () => {
  it('finds turning points on both sides', () => {
    const found = swings(triangle)
    expect(found.some((s) => s.kind === 'high')).toBe(true)
    expect(found.some((s) => s.kind === 'low')).toBe(true)
  })
  it('sees a narrowing triangle', () => {
    expect(findFigure(triangle)?.kind).toMatch(/triangle|wedge/)
  })
  it('finds nothing without candles', () => {
    expect(findFigure([])).toBeNull()
    expect(findLeg([])).toBeNull()
  })
  it('plans a long with the stop below and the target above', () => {
    const plan = planTrade(triangle, 'long', [])!
    expect(plan.stopLoss).toBeLessThan(plan.entry)
    expect(plan.takeProfit).toBeGreaterThan(plan.entry)
  })
})
