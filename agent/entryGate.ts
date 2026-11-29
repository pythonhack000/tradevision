// "Лилит не даёт войти": the pre-trade checklist. Hard rules block the entry, soft ones only warn.

export type GateAnswers = {
  side: 'long' | 'short'
  entry: number
  stop: number
  /** 0 when there is no target yet. */
  take: number
  deposit: number
  positionUsd: number
  hasWrittenPlan: boolean
  isAfterRecentLoss: boolean
  isWithTrend: boolean
}

export type GateBlock = 'bad_numbers' | 'no_plan' | 'bad_stop' | 'too_much_risk' | 'revenge'
export type GateWarning = 'counter_trend' | 'weak_reward'

export type GateVerdict = {
  verdict: 'go' | 'no_go'
  blocks: GateBlock[]
  warnings: GateWarning[]
  riskUsd: number
  riskPct: number
  rewardRisk: number | null
}

export const MAX_RISK_PCT = 2
export const MIN_REWARD_RISK = 1.5

const isPositive = (n: number) => Number.isFinite(n) && n > 0

function stopIsValid(a: GateAnswers): boolean {
  if (!isPositive(a.stop)) return false
  return a.side === 'long' ? a.stop < a.entry : a.stop > a.entry
}

export function gateVerdict(a: GateAnswers): GateVerdict {
  if (!isPositive(a.entry) || !isPositive(a.deposit) || !isPositive(a.positionUsd)) {
    return { verdict: 'no_go', blocks: ['bad_numbers'], warnings: [], riskUsd: 0, riskPct: 0, rewardRisk: null }
  }
  const blocks: GateBlock[] = []
  if (!a.hasWrittenPlan) blocks.push('no_plan')

  const hasStop = stopIsValid(a)
  if (!hasStop) blocks.push('bad_stop')
  const riskPerUnit = hasStop ? Math.abs(a.entry - a.stop) / a.entry : 0
  const riskUsd = a.positionUsd * riskPerUnit
  const riskPct = (riskUsd / a.deposit) * 100
  if (riskPct > MAX_RISK_PCT) blocks.push('too_much_risk')
  if (a.isAfterRecentLoss) blocks.push('revenge')

  const hasTake = isPositive(a.take) && (a.side === 'long' ? a.take > a.entry : a.take < a.entry)
  const rewardRisk = hasStop && hasTake ? Math.abs(a.take - a.entry) / Math.abs(a.entry - a.stop) : null

  const warnings: GateWarning[] = []
  if (!a.isWithTrend) warnings.push('counter_trend')
  if (rewardRisk !== null && rewardRisk < MIN_REWARD_RISK) warnings.push('weak_reward')

  return { verdict: blocks.length ? 'no_go' : 'go', blocks, warnings, riskUsd, riskPct, rewardRisk }
}

/** Lilith's own words for each rule, shown instantly without waiting for a model. */
export const GATE_LINES: Record<GateBlock | GateWarning, string> = {
  bad_numbers: 'Цифры какая-то хуйня. Вход, депозит и размер позиции нормальными числами, пожалуйста.',
  no_plan: 'Плана нет. Без записанного плана ты не трейдер, а лудоман с графиком. Сначала план в журнал.',
  bad_stop: 'Стопа нет или он не с той стороны. Без стопа не пущу, даже не проси.',
  too_much_risk: `Риск больше ${MAX_RISK_PCT}% депозита. Режь позицию, герой, серия из пяти стопов тебя обнулит.`,
  revenge: 'Только что словил убыток и уже лезешь обратно? Это отыгрыш. Час перерыва, потом поговорим.',
  counter_trend: 'Против старшего тренда. Можно, но размер меньше и стоп короче, не геройствуй.',
  weak_reward: `Тейк близко: прибыль меньше ${MIN_REWARD_RISK} риска. Подумай, стоит ли оно того.`,
}
