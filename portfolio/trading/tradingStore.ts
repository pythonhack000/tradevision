// Trading accounts (forex, crypto) and their trades, deposits and withdrawals. Kept in this browser.
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { Market, Movement, TradingAccount } from './tradingStats'

type TradeInput = { symbol: string; side: 'long' | 'short'; pnl: number; note?: string }

type TradingStore = {
  accounts: TradingAccount[]
  movements: Movement[]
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
      addAccount: (name, market, startBalance) => {
        const id = newId()
        set((s) => ({ accounts: [...s.accounts, { id, name: name.trim() || (market === 'forex' ? 'Форекс' : 'Крипта'), market, startBalance, createdAt: Date.now() }] }))
        return id
      },
      removeAccount: (id) => set((s) => ({ accounts: s.accounts.filter((a) => a.id !== id), movements: s.movements.filter((m) => m.accountId !== id) })),
      addTrade: (accountId, t) => set((s) => ({
        movements: [...s.movements, { id: newId(), accountId, kind: 'trade', pnl: t.pnl, symbol: t.symbol.trim().toUpperCase() || '—', side: t.side, note: t.note?.trim() || undefined, at: Date.now() }],
      })),
      addTransfer: (accountId, kind, amount) => set((s) => ({ movements: [...s.movements, { id: newId(), accountId, kind, amount, at: Date.now() }] })),
      removeMovement: (id) => set((s) => ({ movements: s.movements.filter((m) => m.id !== id) })),
    }),
    { name: 'tb.trading.v1', storage: createJSONStorage(() => localStorage) },
  ),
)
