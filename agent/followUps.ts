import { tr } from '../utils/i18n'
import type { Receipt } from './executor'

const MAX_FOLLOW_UPS = 3
const HIGHER_TF: Record<string, string> = { '1m': '15m', '5m': '1H', '15m': '4H', '1H': '4H', '4H': '1D' }

/** Next questions worth one tap, picked from what the reply just did. */
export function followUps(receipts: readonly Receipt[], timeframe: string): string[] {
  const done = receipts.filter((r) => r.ok && !r.undone).map((r) => r.label)
  const has = (prefix: string) => done.some((l) => l.startsWith(prefix))
  const out: string[] = []

  if ((has(tr('Уровень')) || has(tr('Зона'))) && !has(tr('Алерт'))) out.push(tr('Поставь алерты на эти уровни'))
  if ((has(tr('Лонг')) || has(tr('Шорт'))) && !has(tr('Запись'))) out.push(tr('Запиши этот сетап в журнал'))
  if (done.length === 0) out.push(tr('Покажи это на графике'))
  const higher = HIGHER_TF[timeframe]
  out.push(higher ? tr('Переключись на {0} и сравни', higher) : tr('Что сломает этот сценарий?'))
  out.push(tr('Что сломает этот сценарий?'))

  return [...new Set(out)].slice(0, MAX_FOLLOW_UPS)
}
