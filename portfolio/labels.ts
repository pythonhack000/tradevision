import { tr } from '../utils/i18n'
import type { Kind } from './data/types'

export const KIND_LABEL: Record<Kind, string> = {
  stocks: tr('Акции'),
  crypto: tr('Крипта'),
  forex: tr('Валюта'),
  metals: tr('Металлы'),
  realEstate: tr('Недвижимость'),
  vehicle: tr('Транспорт'),
  business: tr('Бизнес'),
  cash: tr('Наличные'),
  other: tr('Другое'),
  debt: tr('Долги'),
}

export function timeAgo(asOf: number, now = Date.now()): string {
  if (asOf === 0) return tr('нет связи')
  const min = Math.round((now - asOf) / 60000)
  if (min < 1) return tr('только что')
  if (min < 60) return tr('{0} мин назад', min)
  const h = Math.round(min / 60)
  return h < 24 ? tr('{0} ч назад', h) : tr('{0} д назад', Math.round(h / 24))
}
