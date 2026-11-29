import type { DrawingObject } from '../types'
import { usePortfolio, selectPrices } from '../portfolio/store'
import { netWorth, valueAsset } from '../portfolio/domain/valuation'
import { KIND_LABEL } from '../portfolio/labels'
import { useAlerts } from './alerts'
import { useJournal } from './journal'
import { formatPrice } from './format'
import { isAiDrawing } from './drawings'

const MAX_ASSETS_IN_PROMPT = 25
const MAX_NOTES_IN_PROMPT = 6
const MAX_DRAWINGS_IN_PROMPT = 12

/** Plain-text capital summary for the model, or null when the user has no assets. */
export function capitalSummary(): string | null {
  const s = usePortfolio.getState()
  if (s.assets.length === 0) return null
  const prices = selectPrices(s)
  const rates = s.rates.rates
  const { totalUsd } = netWorth(s.assets, prices, rates)
  const rows = s.assets.slice(0, MAX_ASSETS_IN_PROMPT).map((a) => {
    const usd = valueAsset(a, prices, rates)
    const detail = a.kind === 'crypto' ? ` (${a.qty} ${a.symbol})` : ''
    return `- ${a.name}${detail}, ${KIND_LABEL[a.kind]}: $${formatPrice(Math.round(usd))}`
  })
  return [`Итого: $${formatPrice(Math.round(totalUsd))}`, ...rows].join('\n')
}

export function alertsSummary(symbol: string): string {
  const active = useAlerts.getState().alerts.filter((a) => a.isActive && a.symbol === symbol)
  if (active.length === 0) return '(нет)'
  return active.map((a) => `- ${a.condition === 'above' ? 'выше' : 'ниже'} ${formatPrice(a.targetPrice)}`).join('\n')
}

export function journalSummary(): string {
  const notes = useJournal.getState().notes.slice(0, MAX_NOTES_IN_PROMPT)
  if (notes.length === 0) return '(пусто)'
  return notes
    .map((n) => `- ${new Date(n.createdAt).toLocaleDateString('ru-RU')} ${n.symbol} @ ${formatPrice(n.price)}: ${n.text}`)
    .join('\n')
}

function describeDrawing(d: DrawingObject): string {
  const who = isAiDrawing(d) ? 'ИИ' : 'пользователь'
  if (d.tool === 'horizontal') return `уровень ${formatPrice(d.start.price)} (${who})`
  if (d.tool === 'longPosition' || d.tool === 'shortPosition') {
    return `${d.tool === 'longPosition' ? 'лонг' : 'шорт'} вход ${formatPrice(d.entryPrice ?? d.start.price)} стоп ${formatPrice(d.stopLoss ?? 0)} тейк ${formatPrice(d.takeProfit ?? 0)} (${who})`
  }
  const lo = Math.min(d.start.price, d.end.price)
  const hi = Math.max(d.start.price, d.end.price)
  return `${d.tool} ${formatPrice(lo)}–${formatPrice(hi)} (${who})`
}

export function drawingsSummary(drawings: readonly DrawingObject[]): string {
  if (drawings.length === 0) return '(чисто)'
  const shown = drawings.slice(-MAX_DRAWINGS_IN_PROMPT).map((d) => `- ${describeDrawing(d)}`)
  const hidden = drawings.length - shown.length
  return hidden > 0 ? [...shown, `- и ещё ${hidden}`].join('\n') : shown.join('\n')
}
