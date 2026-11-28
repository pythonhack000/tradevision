import type { Kind } from '../data/types'

export type Shares = Record<Kind, number>
export type WhatIfResult = {
  before: Shares
  after: Shares
  shift: { kind: Kind; fromPct: number; toPct: number }
}

function toShares(values: Record<Kind, number>): Shares {
  const total = Object.values(values).reduce((s, v) => s + v, 0)
  return Object.fromEntries(
    Object.entries(values).map(([k, v]) => [k, total > 0 ? v / total : 0]),
  ) as Shares
}

/** Allocation shares (0..1) before and after adding deltaUsd to one asset kind. */
export function whatIf(current: Record<Kind, number>, order: { kind: Kind; deltaUsd: number }): WhatIfResult {
  const before = toShares(current)
  const after = toShares({ ...current, [order.kind]: current[order.kind] + order.deltaUsd })
  return {
    before,
    after,
    shift: { kind: order.kind, fromPct: before[order.kind], toPct: after[order.kind] },
  }
}
