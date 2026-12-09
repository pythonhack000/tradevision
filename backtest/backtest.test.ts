import { describe, expect, it } from 'vitest'
import type { CandleData } from '../types'
import { HORIZON_BARS, atr, callAt, gradeCall, type Call } from './signals'
import { FEE, SLIPPAGE, fill } from './trade'
import { binomialTwoSided, maxDrawdown, wilson } from './stats'
import { checkSeries } from './data'

const HOUR = 3600

/** A wavy, trending series: enough structure for the analyzer to find levels. */
function series(n: number, seed = 1): CandleData[] {
  let price = 100
  let s = seed
  const rand = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
  return Array.from({ length: n }, (_, i) => {
    const open = price
    price = Math.max(1, price * (1 + Math.sin(i / 9) * 0.004 + (rand() - 0.5) * 0.01))
    const close = price
    return { time: i * HOUR, open, high: Math.max(open, close) * 1.002, low: Math.min(open, close) * 0.998, close, volume: 1 }
  })
}

const flat = (time: number, open: number, high: number, low: number, close: number): CandleData => ({ time, open, high, low, close })

describe('callAt', () => {
  it('gives the same call whatever happens after the bar, so there is no look-ahead', () => {
    const candles = series(400)
    const at = 300
    const scrambled = [...candles.slice(0, at + 1), ...series(99, 7).map((c, i) => ({ ...c, time: (at + 1 + i) * HOUR, open: c.open * 3, high: c.high * 3, low: c.low * 3, close: c.close * 3 }))]
    expect(callAt(scrambled, at)).toEqual(callAt(candles, at))
  })

  it('returns null before the analyzer has enough candles', () => {
    expect(callAt(series(40), 10)).toBeNull()
  })

  it('measures the target distance in ATRs', () => {
    const call = callAt(series(400), 300)
    expect(call).not.toBeNull()
    expect(call!.atrMultiple).toBeCloseTo(Math.abs(call!.target - call!.start) / atr(series(400).slice(0, 301)), 6)
  })
})

describe('gradeCall', () => {
  const base = Array.from({ length: 10 }, (_, i) => flat(i * HOUR, 100, 100.1, 99.9, 100))
  const call: Call = { index: 9, time: 9 * HOUR, trend: 'bullish', dir: 'up', start: 100, target: 102, atrMultiple: 1 }
  const future = (bars: CandleData[]) => [...base, ...bars, ...Array.from({ length: HORIZON_BARS }, (_, i) => flat((11 + bars.length + i) * HOUR, 100, 100.1, 99.9, 100))]

  it('is a hit when the target comes first and the mirror then misses', () => {
    const graded = gradeCall(future([flat(10 * HOUR, 100, 102.5, 99.5, 102)]), call)
    expect(graded?.verdict.status).toBe('hit')
    expect(graded?.mirror.status).toBe('miss')
    expect(graded?.ambiguous).toBe(false)
  })

  it('marks a bar touching both target and stop as ambiguous', () => {
    const graded = gradeCall(future([flat(10 * HOUR, 100, 102.5, 97.5, 100)]), call)
    expect(graded?.ambiguous).toBe(true)
  })

  it('waits while the deadline is still open', () => {
    expect(gradeCall(base, call)).toBeNull()
  })
})

describe('fill', () => {
  const call: Call = { index: 0, time: 0, trend: 'bullish', dir: 'up', start: 100, target: 102, atrMultiple: 1 }

  it('enters on the next open and pays fees and slippage both ways', () => {
    const candles = [flat(0, 100, 100, 100, 100), flat(HOUR, 100, 103, 99.5, 102.5)]
    const done = fill(candles, call)
    const entry = 100 * (1 + SLIPPAGE)
    const exit = 102 * (1 - SLIPPAGE)
    expect(done?.trade.reason).toBe('target')
    expect(done?.trade.net).toBeCloseTo((exit / entry) * (1 - FEE) ** 2 - 1, 10)
  })

  it('fills a gap through the stop at the open, not at the stop', () => {
    const candles = [flat(0, 100, 100, 100, 100), flat(HOUR, 95, 96, 94, 95)]
    const done = fill(candles, call, { fee: 0, slippage: 0 })
    expect(done?.trade.reason).toBe('stop')
    expect(done?.trade.exit).toBe(95)
  })

  it('counts a bar touching both as the stop', () => {
    const candles = [flat(0, 100, 100, 100, 100), flat(HOUR, 100, 103, 97, 100)]
    expect(fill(candles, call, { fee: 0, slippage: 0 })?.trade.reason).toBe('stop')
  })
})

describe('stats', () => {
  it('wilson interval matches a known value', () => {
    const { low, high } = wilson(50, 100)
    expect(low).toBeCloseTo(0.4038, 3)
    expect(high).toBeCloseTo(0.5962, 3)
  })

  it('binomial test: 60 of 100 at 50% gives p about 0.057', () => {
    expect(binomialTwoSided(60, 100)).toBeCloseTo(0.0569, 3)
    expect(binomialTwoSided(50, 100)).toBeCloseTo(1, 6)
  })

  it('max drawdown is the worst peak-to-trough fall', () => {
    expect(maxDrawdown([1, 1.2, 0.9, 1.5, 1.2])).toBeCloseTo(0.25, 10)
  })
})

describe('checkSeries', () => {
  it('reports gaps and impossible bars', () => {
    const problems = checkSeries([flat(0, 1, 2, 0.5, 1.5), flat(2 * HOUR, 1, 0.9, 0.8, 1)], '1h')
    expect(problems).toEqual([`bad bar at ${2 * HOUR}`, `gap before ${2 * HOUR}`])
  })
})
