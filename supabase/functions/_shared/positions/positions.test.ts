import { describe, expect, it } from 'vitest'
import { closedHeadline, parsePositions, positionHit, positionPnl } from './positions'

const ok = { id: '0b3f1c2e-6d4a-4f7a-9c1e-2a3b4c5d6e7f', accountName: 'Крипта', symbol: 'BTCUSD', side: 'long', entry: 100, stop: 95, take: 110, units: 2, gate: 'go', openedAt: 1_700_000_000_000 }

describe('server positions', () => {
  it('accepts valid positions and refuses junk or a stop on the wrong side', () => {
    expect(parsePositions([ok])).toHaveLength(1)
    expect(parsePositions([{ ...ok, stop: 105 }])).toBeNull()
    expect(parsePositions([{ ...ok, side: 'short', stop: 95 }])).toBeNull()
    expect(parsePositions([{ ...ok, symbol: 'btc; drop' }])).toBeNull()
    expect(parsePositions([{ ...ok, gate: 'maybe' }])).toBeNull()
    expect(parsePositions('nope')).toBeNull()
  })

  it('finds a hit between two readings, the stop first when both are crossed', () => {
    expect(positionHit(ok as never, 100, 111)).toEqual({ reason: 'take', price: 110 })
    expect(positionHit(ok as never, 100, 94)).toEqual({ reason: 'stop', price: 95 })
    expect(positionHit(ok as never, 100, 104)).toBeNull()
    expect(positionHit({ side: 'short', stop: 105, take: 90 }, 106, 89)).toEqual({ reason: 'stop', price: 105 })
    expect(positionHit({ side: 'long', stop: 95, take: 0 }, 100, 500)).toBeNull()
  })

  it('books P&L in money and writes a short headline', () => {
    expect(positionPnl(ok as never, 95)).toBe(-10)
    expect(closedHeadline({ symbol: 'BTCUSD', side: 'long', accountName: 'Крипта', entry: 100, exit: 95, reason: 'stop', pnl: -40, gate: 'no_go', againstWeek: { count: 3, pnl: -90 } }))
      .toBe('Стоп по BTCUSD лонг, −$40')
  })
})
