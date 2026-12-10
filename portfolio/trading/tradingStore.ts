// Trading accounts (forex, crypto) and their trades, deposits and withdrawals. Kept in this browser.
import { tr } from '../../utils/i18n'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { Market, Movement, TradingAccount } from './tradingStats'
import { pnlAt, type ExitReason, type Position } from './positions'

type TradeInput = { symbol: string; side: 'long' | 'short'; pnl: number; note?: string }

type TradingStore = {
  accounts: TradingAccount[]
  movements: Movement[]
  positions: Position[]
  openPosition: (p: Omit<Position, 'id' | 'openedAt'>) => void
  /** Books the result as a trade on the account and drops the position. */
  closePosition: (id: string, exitPrice: number, reason: ExitReason, at?: number) => void
  addAccount: (name: string, market: Market, startBalance: number) => string
  removeAccount: (id: string) => void
  addTrade: (accountId: string, trade: TradeInput) => void
  addTransfer: (accountId: string, kind: 'deposit' | 'withdraw', amount: number) => void
  removeMovement: (id: string) => void
}

const newId = () => crypto.randomUUID()

export const useTrading = create<TradingStore>()(
  persist(
    (set) => ({
      accounts: [],
      movements: [],
      positions: [],
      openPosition: (p) => set((s) => ({ positions: [...s.positions, { ...p, id: newId(), openedAt: Date.now() }] })),
      closePosition: (id, exitPrice, reason, at = Date.now()) => set((s) => {
        const p = s.positions.find((x) => x.id === id)
        if (!p) return {}
        const reasonText = reason === 'take' ? tr('тейк') : reason === 'stop' ? tr('стоп') : tr('закрыта вручную')
        const trade: Movement = {
          id: newId(), accountId: p.accountId, kind: 'trade', symbol: p.symbol, side: p.side, at,
          pnl: Math.round(pnlAt(p, exitPrice) * 100) / 100, gate: p.gate, exitReason: reason,
          note: tr('{0}, вход {1} → выход {2}{3}', reasonText, p.entry, exitPrice, p.gate === 'no_go' ? tr(', против вердикта Лилит') : ''),
        }
        return { positions: s.positions.filter((x) => x.id !== id), movements: [...s.movements, trade] }
      }),
      addAccount: (name, market, startBalance) => {
        const id = newId()
        set((s) => ({ accounts: [...s.accounts, { id, name: name.trim() || (market === 'forex' ? tr('Форекс') : tr('Крипта')), market, startBalance, createdAt: Date.now() }] }))
        return id
      },
      removeAccount: (id) => set((s) => ({ accounts: s.accounts.filter((a) => a.id !== id), movements: s.movements.filter((m) => m.accountId !== id), positions: s.positions.filter((p) => p.accountId !== id) })),
      addTrade: (accountId, t) => set((s) => ({
        movements: [...s.movements, { id: newId(), accountId, kind: 'trade', pnl: t.pnl, symbol: t.symbol.trim().toUpperCase() || '—', side: t.side, note: t.note?.trim() || undefined, at: Date.now() }],
      })),
      addTransfer: (accountId, kind, amount) => set((s) => ({ movements: [...s.movements, { id: newId(), accountId, kind, amount, at: Date.now() }] })),
      removeMovement: (id) => set((s) => ({ movements: s.movements.filter((m) => m.id !== id) })),
    }),
    { name: 'tb.trading.v1', storage: createJSONStorage(() => localStorage) },
  ),
)
