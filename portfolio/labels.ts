import type { Kind } from './data/types'

export const KIND_LABEL: Record<Kind, string> = {
  stocks: 'Акции',
  crypto: 'Крипта',
  forex: 'Валюта',
  metals: 'Металлы',
  realEstate: 'Недвижимость',
  vehicle: 'Транспорт',
  business: 'Бизнес',
  cash: 'Наличные',
  other: 'Другое',
  debt: 'Долги',
}

export function timeAgo(asOf: number, now = Date.now()): string {
  if (asOf === 0) return 'нет связи'
  const min = Math.round((now - asOf) / 60000)
  if (min < 1) return 'только что'
  if (min < 60) return `${min} мин назад`
  const h = Math.round(min / 60)
  return h < 24 ? `${h} ч назад` : `${Math.round(h / 24)} д назад`
}
