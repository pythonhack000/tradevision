// Keeps Lilith honest about the news: every few hours her read of the crypto news flow is saved with
// the BTC price, and a day later it is checked against where BTC actually went. Pure.
import type { Direction } from './mood.ts'

/** One call per this window, so a busy day does not stack near-identical calls. */
export const CALL_EVERY_MS = 6 * 3600_000
/** A call is judged by BTC this long after it was made. */
export const CALL_HORIZON_MS = 24 * 3600_000
/** A move smaller than this either way counts as sideways. */
export const FLAT_MOVE_PCT = 1

export function actualDirection(from: number, to: number): Direction {
  const pct = ((to - from) / from) * 100
  if (pct > FLAT_MOVE_PCT) return 'up'
  if (pct < -FLAT_MOVE_PCT) return 'down'
  return 'flat'
}

export function isHit(call: Direction, from: number, to: number): boolean {
  return call === actualDirection(from, to)
}

export function isCallDue(lastCallAt: number | null, now: number): boolean {
  return lastCallAt === null || now - lastCallAt >= CALL_EVERY_MS
}

export type NewsScore = { hits: number; total: number; nextCheckAt: number | null }

export function newsScore(rows: readonly { madeAt: number; outcome: 'hit' | 'miss' | null }[]): NewsScore {
  const graded = rows.filter((r) => r.outcome !== null)
  const pending = rows.filter((r) => r.outcome === null).map((r) => r.madeAt + CALL_HORIZON_MS)
  return {
    hits: graded.filter((r) => r.outcome === 'hit').length,
    total: graded.length,
    nextCheckAt: pending.length ? Math.min(...pending) : null,
  }
}
