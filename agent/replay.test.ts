import { describe, expect, it } from 'vitest'
import { cutCandles, judgeProjection, nextCandleTime, previousCandleTime, snapToCandle, useReplay } from './replay'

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

  it('steps back and stops at the start of the history', () => {
    expect(previousCandleTime(series, 2 * bar)).toBe(bar)
    expect(previousCandleTime(series, 0)).toBeNull()
  })

  it('snaps a clicked time to the nearest candle', () => {
    expect(snapToCandle(series, 2 * bar + 20)).toBe(2 * bar)
    expect(snapToCandle([], 5)).toBeNull()
  })
})

describe('judgeProjection', () => {
  const up = [{ time: 0, price: 100 }, { time: 3 * bar, price: 110 }]

  it('is a hit when price touches the target before the stop, with the bars it took', () => {
    expect(judgeProjection(up, series, bar)).toEqual({ status: 'hit', target: 110, bars: 3 })
  })

  it('is pending while there is still time and neither target nor stop was touched', () => {
    expect(judgeProjection(up, series.slice(0, 2), bar)).toEqual({ status: 'pending', target: 110, barsLeft: 8 })
  })

  it('still counts a target reached after the drawn path ends, within the longer deadline', () => {
    const slow = [{ time: 0, price: 100 }, { time: 1 * bar, price: 110 }]
    expect(judgeProjection(slow, series, bar)).toEqual({ status: 'hit', target: 110, bars: 3 })
  })

  it('is a miss when price runs as far the other way first', () => {
    const down = [{ time: 0, price: 100 }, { time: 2 * bar, price: 97 }]
    expect(judgeProjection(down, series, bar)).toMatchObject({ status: 'miss', reason: 'stopped', stopLevel: 103, reached: 100 })
  })

  it('is a miss when the deadline passes with neither', () => {
    const far = [{ time: 0, price: 100 }, { time: 1 * bar, price: 200 }]
    expect(judgeProjection(far, series, bar)).toMatchObject({ status: 'miss', reason: 'time', reached: 111 })
  })

  it('judges a short projection by lows', () => {
    const down = [{ time: 3 * bar, price: 108 }, { time: 4 * bar, price: 96 }]
    expect(judgeProjection(down, series, bar)).toEqual({ status: 'hit', target: 96, bars: 1 })
  })
})

describe('replay store', () => {
  it('lets the student aim only before the first hidden candle is shown', () => {
    const r = useReplay.getState()
    r.pick(120)
    useReplay.getState().startAiming()
    expect(useReplay.getState().mode).toBe('aiming')
    useReplay.getState().aim(130)
    expect(useReplay.getState()).toMatchObject({ mode: 'on', studentTarget: 130 })
    useReplay.getState().setCut(180)
    useReplay.getState().startAiming()
    expect(useReplay.getState().mode).toBe('on')
    useReplay.getState().stop()
    expect(useReplay.getState()).toMatchObject({ mode: 'off', studentTarget: null, startCut: null })
  })
})
