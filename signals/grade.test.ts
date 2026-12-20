import { describe, expect, it } from 'vitest'
import { COST_PER_SIDE, ENTRY_WAIT_S, HOLD_S, gradeSignal, netReturn, realStop } from './grade'
import type { Signal } from './parse'

const BAR = 900
const bar = (i: number, open: number, high: number, low: number, close = open) => ({ time: i * BAR, open, high, low, close })
const flat = (from: number, count: number, price: number) => Array.from({ length: count }, (_, i) => bar(from + i, price, price, price))
const LONG: Signal = { coin: 'BTC', side: 'long', entry: { low: 100, high: 100 }, targets: [110, 120], stop: 90, leverage: null }
const WHOLE = (ENTRY_WAIT_S + HOLD_S) / BAR + 1

describe('gradeSignal', () => {
  it('wins at the first target', () => {
    expect(gradeSignal(LONG, [bar(0, 100, 101, 99), bar(1, 101, 111, 100)], 0)).toMatchObject({ status: 'win', entry: 100, exit: 110, exitAt: BAR })
  })

  it('loses when the stop comes first', () => {
    expect(gradeSignal(LONG, [bar(0, 100, 101, 99), bar(1, 99, 100, 89), bar(2, 100, 115, 100)], 0)).toMatchObject({ status: 'loss', exit: 90 })
  })

  it('ignores every candle before the post', () => {
    expect(gradeSignal(LONG, [bar(0, 100, 130, 80), bar(1, 100, 101, 99)], BAR).status).toBe('open')
  })

  it('waits for the entry and drops the call when the move leaves without it', () => {
    expect(gradeSignal(LONG, [bar(0, 105, 111, 104), bar(1, 100, 112, 99)], 0).status).toBe('unfilled')
  })

  it('drops a call whose entry never trades', () => {
    expect(gradeSignal(LONG, flat(0, WHOLE, 105), 0).status).toBe('unfilled')
  })

  it('closes an undecided call at the market after a week', () => {
    expect(gradeSignal(LONG, [bar(0, 100, 100, 100), ...flat(1, WHOLE, 103)], 0)).toMatchObject({ status: 'timeout', exit: 103 })
  })

  it('calls a candle with both ends unclear', () => {
    expect(gradeSignal(LONG, [bar(0, 100, 111, 89)], 0).status).toBe('unclear')
  })

  it('liquidates before a stop the leverage cannot reach', () => {
    const call = { ...LONG, leverage: 20 }
    expect(gradeSignal(call, [bar(0, 100, 101, 99), bar(1, 99, 99, 94.9), bar(2, 100, 115, 100)], 0)).toMatchObject({ status: 'loss', isLiquidated: true, exit: 95 })
  })

  it('mirrors everything for a short', () => {
    const short: Signal = { ...LONG, side: 'short', targets: [90], stop: 110 }
    expect(gradeSignal(short, [bar(0, 100, 101, 99), bar(1, 99, 100, 89)], 0).status).toBe('win')
  })
})

describe('money', () => {
  it('keeps the stop when it protects before the liquidation', () => {
    expect(realStop({ side: 'long', stop: 97, leverage: 10 }, 100)).toEqual({ price: 97, isLiquidation: false })
  })
  it('never loses more than the stake', () => {
    expect(netReturn('long', 100, 50, 10)).toBe(-1)
  })
  it('multiplies move and costs by the leverage', () => {
    expect(netReturn('short', 100, 90, 5)).toBeCloseTo((0.1 - 2 * COST_PER_SIDE) * 5)
  })
})
