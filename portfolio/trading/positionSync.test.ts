import { beforeEach, describe, expect, it } from 'vitest'
import { applyServerClosures, toWire } from './positionSync'
import { useTrading } from './tradingStore'
import { useJournal } from '../../agent/journal'

describe('position sync', () => {
  beforeEach(() => {
    useTrading.setState({ accounts: [], movements: [], positions: [] })
    useJournal.setState({ notes: [] })
  })

  it('sends open positions with their account name', () => {
    const accountId = useTrading.getState().addAccount('Крипта', 'crypto', 1000)
    useTrading.getState().openPosition({ accountId, symbol: 'BTCUSD', side: 'long', entry: 100, stop: 95, take: 110, units: 1, gate: 'go' })
    expect(toWire()).toMatchObject([{ symbol: 'BTCUSD', side: 'long', entry: 100, stop: 95, take: 110, accountName: 'Крипта', gate: 'go' }])
  })

  it('books a position the server closed once, with a journal note, and ignores unknown ids', () => {
    const accountId = useTrading.getState().addAccount('Крипта', 'crypto', 1000)
    useTrading.getState().openPosition({ accountId, symbol: 'BTCUSD', side: 'long', entry: 100, stop: 95, take: 110, units: 2, gate: 'no_go' })
    const [p] = useTrading.getState().positions
    const closed = [{ id: p.id, exitPrice: 95, reason: 'stop' as const, closedAt: 1 }, { id: 'unknown', exitPrice: 1, reason: 'take' as const, closedAt: 1 }]
    expect(applyServerClosures(closed)).toBe(1)
    expect(applyServerClosures(closed)).toBe(0)
    expect(useTrading.getState().movements[0]).toMatchObject({ pnl: -10, exitReason: 'stop', gate: 'no_go' })
    expect(useJournal.getState().notes[0].text).toContain('против вердикта Лилит')
  })
})
