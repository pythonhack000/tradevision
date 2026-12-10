import { KINDS, type Kind } from '../data/types'

/** Below this a slot cannot hold its label, so the board scrolls sideways instead. */
export const MIN_SLOT = 108
const MAX_SLOT = 210
const DOODLE_MAX = 168
const DOODLE_MIN_SHARE = 0.5
/** A ridge must span at least this share of the capital, or a one-dollar wiggle looks like the Alps. */
const MIN_SPAN_SHARE = 0.06

export type Standing = { kind: Kind; usd: number; x: number; size: number }

/** Which kinds to draw: biggest first, debts last. */
export function ownedKinds(byKind: Record<Kind, number>): Kind[] {
  return KINDS.filter((k) => byKind[k] !== 0).sort((a, b) => byKind[b] - byKind[a])
}

export function boardWidth(count: number, available: number): number {
  return Math.max(available, count * MIN_SLOT)
}

/** Places each kind on the ground line. The more it is worth, the bigger it is drawn. */
export function standUp(byKind: Record<Kind, number>, width: number): Standing[] {
  const kinds = ownedKinds(byKind)
  if (kinds.length === 0) return []
  const slot = Math.min(MAX_SLOT, width / kinds.length)
  const start = (width - slot * kinds.length) / 2
  const top = Math.max(...kinds.map((k) => Math.abs(byKind[k])))
  const largest = Math.min(DOODLE_MAX, slot * 0.9)
  return kinds.map((kind, i) => {
    const share = Math.sqrt(Math.abs(byKind[kind]) / top)
    return { kind, usd: byKind[kind], x: start + slot * (i + 0.5), size: largest * (DOODLE_MIN_SHARE + (1 - DOODLE_MIN_SHARE) * share) }
  })
}

/** Maps values to ridge heights between `top` and `bottom` (screen y, so top is the smaller number). */
export function ridge(values: readonly number[], width: number, top: number, bottom: number): { x: number; y: number }[] {
  if (values.length < 2) return []
  const max = Math.max(...values)
  const span = Math.max(max - Math.min(...values), Math.abs(max) * MIN_SPAN_SHARE) || 1
  return values.map((v, i) => ({ x: (i / (values.length - 1)) * width, y: top + ((max - v) / span) * (bottom - top) }))
}

type Day = { day: string }

/** Snapshots within the last `days` (0 = all), oldest first. */
export function sliceHistory<T extends Day>(history: readonly T[], days: number, today: string): T[] {
  if (days === 0) return [...history]
  const from = new Date(`${today}T00:00:00Z`)
  from.setUTCDate(from.getUTCDate() - days)
  const limit = from.toISOString().slice(0, 10)
  return history.filter((s) => s.day >= limit)
}
