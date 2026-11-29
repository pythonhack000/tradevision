import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'

export type AgentAlert = {
  id: string
  symbol: string
  targetPrice: number
  condition: 'above' | 'below'
  isActive: boolean
  createdAt: number
  triggeredAt?: number
  source: 'ai' | 'user'
  /** Why the alert exists, shown when it fires. */
  note?: string
  /** Price when the alert was set, to tell how far the market moved by the time it fired. */
  basePrice?: number
}

/** Two alerts closer than this share of price count as "the same level" for removal. */
const SAME_LEVEL_SHARE = 0.005
const MAX_ALERTS = 100

/** Active alerts whose level the price reached. Uses the previous price so a jump through the level still fires. */
export function findTriggered(alerts: readonly AgentAlert[], symbol: string, prevPrice: number, price: number): AgentAlert[] {
  if (!(price > 0)) return []
  const low = Math.min(prevPrice > 0 ? prevPrice : price, price)
  const high = Math.max(prevPrice > 0 ? prevPrice : price, price)
  return alerts.filter((a) => {
    if (!a.isActive || a.symbol !== symbol) return false
    return a.condition === 'above' ? high >= a.targetPrice : low <= a.targetPrice
  })
}

export function isSameLevel(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(a, b) * SAME_LEVEL_SHARE
}

type AlertState = {
  alerts: AgentAlert[]
  add: (input: Pick<AgentAlert, 'symbol' | 'targetPrice' | 'condition' | 'source' | 'note' | 'basePrice'>) => AgentAlert
  remove: (id: string) => void
  restore: (alert: AgentAlert) => void
  /** Removes alerts on the symbol at (or near) a price, or all of them. Returns what was removed. */
  removeAt: (symbol: string, price: number | 'ALL') => AgentAlert[]
  markTriggered: (ids: readonly string[]) => void
}

export const useAlerts = create<AlertState>()(
  persist(
    (set, get) => ({
      alerts: [],
      add: (input) => {
        const alert: AgentAlert = { ...input, id: crypto.randomUUID(), isActive: true, createdAt: Date.now() }
        set((s) => ({ alerts: [alert, ...s.alerts].slice(0, MAX_ALERTS) }))
        return alert
      },
      remove: (id) => set((s) => ({ alerts: s.alerts.filter((a) => a.id !== id) })),
      restore: (alert) => set((s) => ({ alerts: [alert, ...s.alerts.filter((a) => a.id !== alert.id)] })),
      removeAt: (symbol, price) => {
        const removed = get().alerts.filter(
          (a) => a.symbol === symbol && (price === 'ALL' || isSameLevel(a.targetPrice, price)),
        )
        const ids = new Set(removed.map((a) => a.id))
        set((s) => ({ alerts: s.alerts.filter((a) => !ids.has(a.id)) }))
        return removed
      },
      markTriggered: (ids) => {
        const hit = new Set(ids)
        const now = Date.now()
        set((s) => ({ alerts: s.alerts.map((a) => (hit.has(a.id) ? { ...a, isActive: false, triggeredAt: now } : a)) }))
      },
    }),
    { name: 'tb.agent.alerts', storage: createJSONStorage(() => localStorage) },
  ),
)
