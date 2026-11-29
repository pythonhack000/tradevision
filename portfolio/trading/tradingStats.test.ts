import { describe, expect, it } from 'vitest'
import { accountStats, amountProblem, type Movement, type TradingAccount } from './tradingStats'

const acc: TradingAccount = { id: 'a', name: 'Форекс', market: 'forex', startBalance: 1000, createdAt: 0 }
const trade = (at: number, pnl: number): Movement => ({ id: `t${at}`, accountId: 'a', kind: 'trade', pnl, symbol: 'EURUSD', side: 'long', at })

describe('accountStats', () => {
  it('books trades, deposits and withdrawals into the balance and P&L', () => {
    const s = accountStats(acc, [trade(1, 200), trade(2, -100), { id: 'd', accountId: 'a', kind: 'deposit', amount: 500, at: 3 }, { id: 'w', accountId: 'a', kind: 'withdraw', amount: 100, at: 4 }])
    expect(s.balance).toBe(1500)
    expect(s.pnl).toBe(100)
    expect(s.netDeposits).toBe(1400)
    expect(s.pnlPct).toBeCloseTo(100 / 1400)
    expect(s.trades).toBe(2)
    expect(s.winRate).toBe(0.5)
    expect(s.profitFactor).toBe(2)
    expect(s.curve.map((p) => p.balance)).toEqual([1000, 1200, 1100, 1600, 1500])
  })

  it('measures drawdown on trading only, not on withdrawals', () => {
    const s = accountStats(acc, [trade(1, 1000), trade(2, -500), { id: 'w', accountId: 'a', kind: 'withdraw', amount: 1000, at: 3 }])
    expect(s.maxDrawdown).toBeCloseTo(500 / 2000)
  })

  it('ignores other accounts and has empty stats with no trades', () => {
    const s = accountStats(acc, [{ ...trade(1, 50), accountId: 'b' }])
    expect(s).toMatchObject({ balance: 1000, trades: 0, winRate: null, profitFactor: null, maxDrawdown: 0 })
  })
})

describe('amountProblem', () => {
  it('validates amounts by kind', () => {
    expect(amountProblem('150,5', 'trade')).toBeNull()
    expect(amountProblem('-40', 'trade')).toBeNull()
    expect(amountProblem('0', 'trade')).not.toBeNull()
    expect(amountProblem('-5', 'deposit')).not.toBeNull()
    expect(amountProblem('abc', 'withdraw')).toBe('Введи число')
    expect(amountProblem('0', 'start')).toBeNull()
  })
})
