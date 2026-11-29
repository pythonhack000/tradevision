import type { Receipt } from './executor'

const MAX_FOLLOW_UPS = 3
const HIGHER_TF: Record<string, string> = { '1m': '15m', '5m': '1H', '15m': '4H', '1H': '4H', '4H': '1D' }

/** Next questions worth one tap, picked from what the reply just did. */
export function followUps(receipts: readonly Receipt[], timeframe: string): string[] {
  const done = receipts.filter((r) => r.ok && !r.undone).map((r) => r.label)
  const has = (prefix: string) => done.some((l) => l.startsWith(prefix))
  const out: string[] = []

  if ((has('Уровень') || has('Зона')) && !has('Алерт')) out.push('Поставь алерты на эти уровни')
  if ((has('Лонг') || has('Шорт')) && !has('Запись')) out.push('Запиши этот сетап в журнал')
  if (done.length === 0) out.push('Покажи это на графике')
  const higher = HIGHER_TF[timeframe]
  out.push(higher ? `Переключись на ${higher} и сравни` : 'Что сломает этот сценарий?')
  out.push('Что сломает этот сценарий?')

  return [...new Set(out)].slice(0, MAX_FOLLOW_UPS)
}
