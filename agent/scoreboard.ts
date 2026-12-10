// Replay score: who called the move, Lilith or the student, per timeframe, plus Lilith's public record.
import { tr } from '../utils/i18n'
import { postCloud } from '../services/cloudAI'

/** 2025-07-01 UTC: earlier rounds are not scored, the models may remember what came next. Same as the server. */
export const EXAM_FROM = 1_751_328_000
/** How far ahead a student's target reaches, in bars; Lilith's path uses the same span. */
export const STUDENT_HORIZON_BARS = 16

export type Who = 'lilith' | 'student'
export type ScoreRow = { who: Who; timeframe: string; hits: number; total: number }
export type Stats = { mine: ScoreRow[]; lilithAll: ScoreRow[] }

export function isExamCut(cutTime: number): boolean {
  return cutTime >= EXAM_FROM
}

export function score(rows: readonly ScoreRow[], who: Who, timeframe: string): { hits: number; total: number; pct: number | null } {
  const row = rows.find((r) => r.who === who && r.timeframe === timeframe)
  const hits = row?.hits ?? 0
  const total = row?.total ?? 0
  return { hits, total, pct: total ? Math.round((hits / total) * 100) : null }
}

/** "ты 3/5 (60%) · Лилит 4/5 (80%) · Лилит у всех 62% из 148", leaving out sides with no rounds yet. */
export function scoreLine(stats: Stats | null, timeframe: string): string | null {
  if (!stats) return null
  const me = score(stats.mine, 'student', timeframe)
  const her = score(stats.mine, 'lilith', timeframe)
  const all = score(stats.lilithAll, 'lilith', timeframe)
  const parts = [
    me.total ? tr('ты {0}/{1} ({2}%)', me.hits, me.total, me.pct) : null,
    her.total ? tr('Лилит {0}/{1} ({2}%)', her.hits, her.total, her.pct) : null,
    all.total ? tr('Лилит у всех {0}% из {1}', all.pct, all.total) : null,
  ].filter(Boolean)
  return parts.length ? tr('Счёт на {0}: {1}', timeframe, parts.join(' · ')) : null
}

export async function fetchStats(): Promise<Stats | null> {
  try {
    return await postCloud<Stats>('replay.stats')
  } catch (error) {
    console.warn('Replay score unavailable', error)
    return null
  }
}

export async function recordRound(round: { who: Who; symbol: string; timeframe: string; cutTime: number; status: 'hit' | 'miss' }): Promise<boolean> {
  try {
    await postCloud('replay.record', { result: round })
    return true
  } catch (error) {
    console.warn('Replay round not saved', error)
    return false
  }
}
