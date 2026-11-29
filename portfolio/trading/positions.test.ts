import { describe, expect, it } from 'vitest'
import { checkExit, obedience, pnlAt, type Position } from './positions'

const opened = 1_000_000_000
const long: Position = { id: 'p', accountId: 'a', symbol: 'BTCUSD', side: 'long', entry: 100, stop: 95, take: 110, units: 2, gate: 'go', openedAt: opened * 1000 }
const c = (i: number, low: number, high: number) => ({ time: opened + i * 60, open: 100, high, low, close: 100, volume: 1 })

describe('positions', () => {
  it('computes P&L for long and short', () => {
    expect(pnlAt(long, 110)).toBe(20)
    expect(pnlAt({ ...long, side: 'short' }, 110)).toBe(-20)
  })

  it('closes on the take or the stop, whichever price touches first', () => {
    expect(checkExit(long, [c(0, 99, 104), c(1, 101, 111)], 60)).toEqual({ price: 110, reason: 'take', at: (opened + 60) * 1000 })
    expect(checkExit(long, [c(0, 94, 104)], 60)).toMatchObject({ price: 95, reason: 'stop' })
    expect(checkExit(long, [c(0, 96, 109)], 60)).toBeNull()
  })

  it('counts a candle that touched both as a stop', () => {
    expect(checkExit(long, [c(0, 90, 120)], 60)).toMatchObject({ reason: 'stop' })
  })

  it('ignores candles that closed before the position was opened', () => {
    expect(checkExit(long, [c(-5, 80, 90), c(0, 99, 101)], 60)).toBeNull()
  })

  it('closes a short by highs for the stop and lows for the take', () => {
    const short: Position = { ...long, side: 'short', stop: 105, take: 90 }
    expect(checkExit(short, [c(0, 89, 101)], 60)).toMatchObject({ reason: 'take', price: 90 })
    expect(checkExit(short, [c(0, 99, 106)], 60)).toMatchObject({ reason: 'stop', price: 105 })
  })

  it('without a take only the stop closes it', () => {
    expect(checkExit({ ...long, take: 0 }, [c(0, 99, 500)], 60)).toBeNull()
  })

  it('splits results by whether Lilith let the trade in', () => {
    expect(obedience([{ gate: 'go', pnl: 50 }, { gate: 'no_go', pnl: -80 }, { gate: 'go', pnl: -10 }, { pnl: 5 }])).toEqual({
      withLilith: { trades: 2, pnl: 40 }, againstLilith: { trades: 1, pnl: -80 },
    })
  })
})
