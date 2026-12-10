import { tr } from '../../utils/i18n'
// Trading account math: balance, P&L and the numbers a trader is judged by. Pure; amounts in the
// account currency (USD).

export type Market = 'forex' | 'crypto'
export type TradingAccount = { id: string; name: string; market: Market; startBalance: number; createdAt: number }
export type Movement =
  | { id: string; accountId: string; kind: 'deposit' | 'withdraw'; amount: number; at: number }
  | {
      id: string; accountId: string; kind: 'trade'; pnl: number; symbol: string; side: 'long' | 'short'; note?: string; at: number
      /** Set for trades recorded through «Хочу войти»: Lilith's verdict and how the position closed. */
      gate?: 'go' | 'no_go'; exitReason?: 'take' | 'stop' | 'manual'
    }

export type AccountStats = {
  balance: number
  netDeposits: number
  pnl: number
  /** P&L relative to the money put in (start plus deposits minus withdrawals). */
  pnlPct: number | null
  trades: number
  winRate: number | null
  avgWin: number | null
  avgLoss: number | null
  /** Gross profit / gross loss; null until there is a loss to divide by. */
  profitFactor: number | null
  /** Largest fall from a peak of the trading equity, as a share of that peak. */
  maxDrawdown: number
  /** Balance after the start and after each movement, oldest first, for the equity line. */
  curve: { at: number; balance: number }[]
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)

export function accountStats(account: TradingAccount, movements: readonly Movement[]): AccountStats {
  const own = movements.filter((m) => m.accountId === account.id).sort((a, b) => a.at - b.at)
  let balance = account.startBalance
  let netDeposits = account.startBalance
  let peak = balance
  let maxDrawdown = 0
  const curve = [{ at: account.createdAt, balance }]
  for (const m of own) {
    if (m.kind === 'trade') {
      balance += m.pnl
      peak = Math.max(peak, balance)
      if (peak > 0) maxDrawdown = Math.max(maxDrawdown, (peak - balance) / peak)
    } else {
      const signed = m.kind === 'deposit' ? m.amount : -m.amount
      balance += signed
      netDeposits += signed
      // Money moved in or out is not performance: shift the peak with it.
      peak = Math.max(balance, peak + signed)
    }
    curve.push({ at: m.at, balance })
  }
  const trades = own.filter((m): m is Extract<Movement, { kind: 'trade' }> => m.kind === 'trade')
  const wins = trades.filter((t) => t.pnl > 0).map((t) => t.pnl)
  const losses = trades.filter((t) => t.pnl < 0).map((t) => t.pnl)
  const grossLoss = -losses.reduce((a, b) => a + b, 0)
  const pnl = trades.reduce((sum, t) => sum + t.pnl, 0)
  return {
    balance,
    netDeposits,
    pnl,
    pnlPct: netDeposits > 0 ? pnl / netDeposits : null,
    trades: trades.length,
    winRate: trades.length ? wins.length / trades.length : null,
    avgWin: mean(wins),
    avgLoss: mean(losses),
    profitFactor: grossLoss > 0 ? wins.reduce((a, b) => a + b, 0) / grossLoss : null,
    maxDrawdown,
    curve,
  }
}

/** Why an amount cannot be booked, or null when it can. */
export function amountProblem(raw: string, kind: 'deposit' | 'withdraw' | 'trade' | 'start'): string | null {
  const value = Number(raw.replace(',', '.').replace(/\s/g, ''))
  if (!raw.trim() || !Number.isFinite(value)) return tr('Введи число')
  if (kind === 'trade') return value === 0 ? tr('Результат сделки не может быть нулём') : null
  if (kind === 'start') return value < 0 ? tr('Баланс не может быть отрицательным') : null
  return value <= 0 ? tr('Сумма должна быть больше нуля') : null
}
