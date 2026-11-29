// Bar replay results sent by the browser. Only rounds cut after the models' training data count:
// before that Lilith may simply remember what happened next.

/** 2025-07-01 UTC. Mirrored in the browser (agent/scoreboard.ts). */
export const EXAM_FROM = 1_751_328_000
const TIMEFRAMES = ['1m', '5m', '15m', '1H', '4H', '1D'] as const
const SYMBOL = /^[A-Z0-9]{3,15}$/

export type ReplayResult = {
  who: 'lilith' | 'student'
  symbol: string
  timeframe: (typeof TIMEFRAMES)[number]
  cutTime: number
  status: 'hit' | 'miss'
}

export function parseReplayResult(raw: unknown, now: number): ReplayResult | null {
  if (!raw || typeof raw !== 'object') return null
  const { who, symbol, timeframe, cutTime, status } = raw as Record<string, unknown>
  if (who !== 'lilith' && who !== 'student') return null
  if (typeof symbol !== 'string' || !SYMBOL.test(symbol)) return null
  if (!TIMEFRAMES.includes(timeframe as ReplayResult['timeframe'])) return null
  if (status !== 'hit' && status !== 'miss') return null
  if (typeof cutTime !== 'number' || !Number.isInteger(cutTime) || cutTime < EXAM_FROM || cutTime > now) return null
  return { who, symbol, timeframe: timeframe as ReplayResult['timeframe'], cutTime, status }
}

export type ScoreRow = { who: 'lilith' | 'student'; timeframe: string; hits: number; total: number }
