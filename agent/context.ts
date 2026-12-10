import { LOCALE, tr } from '../utils/i18n'
import type { DrawingObject } from '../types'
import { usePortfolio, selectPrices } from '../portfolio/store'
import { netWorth, valueAsset } from '../portfolio/domain/valuation'
import { KIND_LABEL } from '../portfolio/labels'
import { useAlerts } from './alerts'
import { useJournal } from './journal'
import { formatPrice } from './format'
import { isAiDrawing } from './drawings'
import { useTrading } from '../portfolio/trading/tradingStore'
import { accountStats } from '../portfolio/trading/tradingStats'
import { obedience } from '../portfolio/trading/positions'

const MAX_ASSETS_IN_PROMPT = 25
const MAX_TRADES_IN_PROMPT = 10

const share = (n: number | null) => (n === null ? '—' : `${Math.round(n * 100)}%`)

/** The trading accounts and their recent trades, so Lilith judges real results, not just plans. */
export function tradingSummary(): string | null {
  const { accounts, movements, positions } = useTrading.getState()
  if (accounts.length === 0) return null
  const lines: string[] = []
  for (const a of accounts) {
    const st = accountStats(a, movements)
    lines.push(tr('- {0} ({1}): баланс ${2}, P&L торговлей ${3}, сделок {4}, винрейт {5}, макс. просадка {6}', a.name, a.market === 'forex' ? tr('форекс') : tr('крипта'), formatPrice(Math.round(st.balance)), formatPrice(Math.round(st.pnl)), st.trades, share(st.winRate), share(st.maxDrawdown)))
    const trades = movements
      .filter((m) => m.accountId === a.id)
      .flatMap((m) => (m.kind === 'trade' ? [m] : []))
      .sort((x, y) => y.at - x.at)
      .slice(0, MAX_TRADES_IN_PROMPT)
    const followed = obedience(movements.flatMap((m) => (m.accountId === a.id && m.kind === 'trade' ? [m] : [])))
    if (followed.withLilith.trades || followed.againstLilith.trades) {
      lines.push(tr('  По твоему вердикту: с тобой {0} сделок, итог {1}$; против тебя {2}, итог {3}$', followed.withLilith.trades, followed.withLilith.pnl.toFixed(2), followed.againstLilith.trades, followed.againstLilith.pnl.toFixed(2)))
    }
    for (const p of positions.filter((x) => x.accountId === a.id)) {
      lines.push(tr('  ОТКРЫТА: {0} {1} вход {2}, стоп {3}, тейк {4}{5}', p.symbol, p.side === 'long' ? tr('лонг') : tr('шорт'), p.entry, p.stop, p.take || tr('нет'), p.gate === 'no_go' ? tr(', вошёл против твоего вердикта') : ''))
    }
    for (const t of trades) {
      lines.push(`  ${new Date(t.at).toLocaleDateString(LOCALE)} ${t.symbol} ${t.side === 'long' ? tr('лонг') : tr('шорт')} ${t.pnl >= 0 ? '+' : ''}${t.pnl.toFixed(2)}$${t.note ? ` (${t.note})` : ''}`)
    }
  }
  return lines.join('\n')
}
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
  return [tr('Итого: ${0}', formatPrice(Math.round(totalUsd))), ...rows].join('\n')
}

export function alertsSummary(symbol: string): string {
  const active = useAlerts.getState().alerts.filter((a) => a.isActive && a.symbol === symbol)
  if (active.length === 0) return tr('(нет)')
  return active.map((a) => `- ${a.condition === 'above' ? tr('выше') : tr('ниже')} ${formatPrice(a.targetPrice)}`).join('\n')
}

export function journalSummary(): string {
  const notes = useJournal.getState().notes.slice(0, MAX_NOTES_IN_PROMPT)
  if (notes.length === 0) return tr('(пусто)')
  return notes
    .map((n) => `- ${new Date(n.createdAt).toLocaleDateString(LOCALE)} ${n.symbol} @ ${formatPrice(n.price)}: ${n.text}`)
    .join('\n')
}

function describeDrawing(d: DrawingObject): string {
  const who = isAiDrawing(d) ? tr('ИИ') : tr('пользователь')
  if (d.tool === 'horizontal') return tr('уровень {0} ({1})', formatPrice(d.start.price), who)
  if (d.tool === 'longPosition' || d.tool === 'shortPosition') {
    return tr('{0} вход {1} стоп {2} тейк {3} ({4})', d.tool === 'longPosition' ? tr('лонг') : tr('шорт'), formatPrice(d.entryPrice ?? d.start.price), formatPrice(d.stopLoss ?? 0), formatPrice(d.takeProfit ?? 0), who)
  }
  const lo = Math.min(d.start.price, d.end.price)
  const hi = Math.max(d.start.price, d.end.price)
  return `${d.tool} ${formatPrice(lo)}–${formatPrice(hi)} (${who})`
}

export function drawingsSummary(drawings: readonly DrawingObject[]): string {
  if (drawings.length === 0) return tr('(чисто)')
  const shown = drawings.slice(-MAX_DRAWINGS_IN_PROMPT).map((d) => `- ${describeDrawing(d)}`)
  const hidden = drawings.length - shown.length
  return hidden > 0 ? [...shown, tr('- и ещё {0}', hidden)].join('\n') : shown.join('\n')
}
