import type { Kind } from '../data/types'
import { allocationShares } from './valuation'

/** What stands out in the capital, for Lilith to say by hand next to the number. */
export type Remark =
  | { what: 'debt'; pct: number }
  | { what: 'onePlace'; kind: Kind; pct: number }
  | { what: 'noCash'; pct: number }
  | { what: 'allCash'; pct: number }
  | { what: 'fine' }

export const LIQUID: readonly Kind[] = ['cash', 'crypto', 'stocks', 'forex']
const DEBT_LOUD = 0.25
const ONE_PLACE = 0.6
const CASH_POOR = 0.1
const CASH_ONLY = 0.7

export function remark(byKind: Record<Kind, number>): Remark {
  const shares = allocationShares(byKind)
  const owned = Object.values(byKind).reduce((sum, v) => sum + Math.max(0, v), 0)
  const pct = (share: number) => Math.round(share * 100)
  if (owned <= 0) return byKind.debt < 0 ? { what: 'debt', pct: 100 } : { what: 'fine' }
  const debt = Math.abs(Math.min(0, byKind.debt)) / owned
  if (debt >= DEBT_LOUD) return { what: 'debt', pct: pct(debt) }
  if (shares.cash >= CASH_ONLY) return { what: 'allCash', pct: pct(shares.cash) }
  const [kind, top] = (Object.entries(shares) as [Kind, number][]).reduce((a, b) => (b[1] > a[1] ? b : a))
  if (top >= ONE_PLACE) return { what: 'onePlace', kind, pct: pct(top) }
  const liquid = LIQUID.reduce((sum, k) => sum + Math.max(0, byKind[k]), 0) / owned
  return liquid < CASH_POOR ? { what: 'noCash', pct: pct(liquid) } : { what: 'fine' }
}
