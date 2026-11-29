import { describe, expect, it } from 'vitest'
import { cutCandles, judgeProjection, nextCandleTime, snapToCandle } from './replay'

const bar = 60
const candle = (i: number, low: number, high: number) => ({ time: i * bar, open: low, high, low, close: high, volume: 1 })
const series = [candle(0, 99, 101), candle(1, 100, 103), candle(2, 102, 106), candle(3, 104, 111), candle(4, 95, 105)]

describe('replay cut', () => {
  it('shows only the candles up to the cut', () => {
    expect(cutCandles(series, 2 * bar).map((c) => c.time)).toEqual([0, 60, 120])
    expect(cutCandles(series, null)).toHaveLength(5)
  })

  it('steps to the next candle and stops at the present', () => {
    expect(nextCandleTime(series, 2 * bar)).toBe(3 * bar)
    expect(nextCandleTime(series, 4 * bar)).toBeNull()
  })

  it('snaps a clicked time to the nearest candle', () => {
    expect(snapToCandle(series, 2 * bar + 20)).toBe(2 * bar)
    expect(snapToCandle([], 5)).toBeNull()
  })
})

describe('judgeProjection', () => {
  const up = [{ time: 0, price: 100 }, { time: 3 * bar, price: 110 }]

  it('is a hit when price touches the target in time, with the bars it took', () => {
    expect(judgeProjection(up, series, bar)).toEqual({ status: 'hit', target: 110, bars: 3 })
  })

  it('is pending while the projection still has time', () => {
    expect(judgeProjection(up, series.slice(0, 2), bar)).toEqual({ status: 'pending', target: 110, barsLeft: 2 })
  })

  it('is a miss when the time runs out, with how far price got', () => {
    const tooHigh = [{ time: 0, price: 100 }, { time: 2 * bar, price: 120 }]
    expect(judgeProjection(tooHigh, series, bar)).toEqual({ status: 'miss', target: 120, reached: 106 })
  })

  it('judges a short projection by lows', () => {
    const down = [{ time: 3 * bar, price: 108 }, { time: 4 * bar, price: 96 }]
    expect(judgeProjection(down, series, bar)).toEqual({ status: 'hit', target: 96, bars: 1 })
  })
})
