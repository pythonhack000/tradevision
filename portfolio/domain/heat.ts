import type { Kind } from '../data/types'

export type HeatInput = {
  leverage: number
  marginUsage: number
  maxPositionShare: number
  dailyLossPct: number
}
export type Heat = 0 | 1 | 2 | 3 | 4 | 5

/** value >= threshold[i] means level i + 1. */
export const HEAT_THRESHOLDS: Record<keyof HeatInput, readonly number[]> = {
  leverage: [1, 2, 5, 10, 15],
  marginUsage: [0.2, 0.35, 0.5, 0.65, 0.8],
  maxPositionShare: [0.15, 0.25, 0.35, 0.5, 0.65],
  dailyLossPct: [0.01, 0.02, 0.03, 0.04, 0.05],
}

export const HOLD_TO_CONFIRM_HEAT: Heat = 4

function levelFor(value: number, thresholds: readonly number[]): number {
  return thresholds.filter((t) => value >= t).length
}

export function heatLevel(input: HeatInput): Heat {
  const levels = (Object.keys(HEAT_THRESHOLDS) as (keyof HeatInput)[]).map((key) =>
    levelFor(input[key], HEAT_THRESHOLDS[key]),
  )
  return Math.max(0, ...levels) as Heat
}

/** Property, physical metal, vehicles, business stakes and debts are not tradable positions; they never drive concentration heat. */
const ILLIQUID: ReadonlySet<Kind> = new Set<Kind>(['realEstate', 'metals', 'vehicle', 'business', 'debt'])

export function liquidConcentration(positions: readonly { kind: Kind; usd: number }[]): number {
  const liquid = positions.filter((p) => !ILLIQUID.has(p.kind) && p.usd > 0)
  const total = liquid.reduce((s, p) => s + p.usd, 0)
  return total > 0 ? Math.max(...liquid.map((p) => p.usd)) / total : 0
}

export type Position = { key: string; kind: Kind; usd: number }

/** Positions after an order that adds deltaUsd to the position with this key (created if absent). */
export function positionsAfterOrder(positions: readonly Position[], order: { key: string; kind: Kind; deltaUsd: number }): Position[] {
  const exists = positions.some((p) => p.key === order.key)
  if (!exists) return [...positions, { key: order.key, kind: order.kind, usd: order.deltaUsd }]
  return positions.map((p) => (p.key === order.key ? { ...p, usd: p.usd + order.deltaUsd } : p))
}
