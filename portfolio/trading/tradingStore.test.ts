import { beforeEach, describe, expect, it } from 'vitest'
import { useTrading } from './tradingStore'

describe('trading store positions', () => {
  beforeEach(() => useTrading.setState({ accounts: [], movements: [], positions: [] }))

  it('closing a position books its P&L as a trade with the verdict and drops it', () => {
    const accountId = useTrading.getState().addAccount('Крипта', 'crypto', 1000)
    useTrading.getState().openPosition({ accountId, symbol: 'BTCUSD', side: 'short', entry: 100, stop: 105, take: 90, units: 3, gate: 'no_go' })
    const [p] = useTrading.getState().positions
    useTrading.getState().closePosition(p.id, 90, 'take')
    const { positions, movements } = useTrading.getState()
    expect(positions).toHaveLength(0)
    expect(movements[0]).toMatchObject({ kind: 'trade', pnl: 30, gate: 'no_go', exitReason: 'take', symbol: 'BTCUSD', side: 'short' })
    expect(movements[0].kind === 'trade' && movements[0].note).toContain('против вердикта Лилит')
  })

  it('removing an account removes its open positions too', () => {
    const accountId = useTrading.getState().addAccount('Форекс', 'forex', 500)
    useTrading.getState().openPosition({ accountId, symbol: 'EURUSD', side: 'long', entry: 1.1, stop: 1.09, take: 0, units: 1000, gate: 'go' })
    useTrading.getState().removeAccount(accountId)
    expect(useTrading.getState().positions).toHaveLength(0)
  })
})
