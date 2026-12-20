import { BINANCE_API } from '../services/binance'
import { LOCALE, tr } from '../utils/i18n'
import { getBinanceSymbol } from '../services/dataService'
import type { AgentAlert } from './alerts'
import type { JournalNote } from './journal'
import type { Visit } from './visit'
import { formatPrice } from './format'

/** A briefing appears only after a break at least this long. */
export const BRIEF_MIN_GAP_MS = 6 * 60 * 60 * 1000
/** Journal notes older than this are not "your plan" any more. */
const PLAN_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000
const HOUR = 60 * 60 * 1000

export type BriefLine = { id: string; label: string; text: string }
export type Briefing = { title: string; lines: BriefLine[] }
export type Range = { low: number; high: number }

export type BriefInput = {
  now: number
  last: Visit
  symbol: string
  price: number
  totalUsd: number | null
  /** Alerts that the price crossed while the page was closed, with the range that crossed them. */
  missed: readonly { alert: AgentAlert; range: Range }[]
  /** Horizontal levels the user or AI drew, and active alert prices, for this symbol. */
  levels: readonly number[]
  notes: readonly JournalNote[]
}

function pct(from: number, to: number): string {
  const p = ((to - from) / from) * 100
  return `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p).toFixed(1)}%`
}

function away(ms: number): string {
  const h = Math.round(ms / HOUR)
  return h < 48 ? tr('{0} ч', h) : tr('{0} дн', Math.round(h / 24))
}

function greeting(now: number): string {
  const h = new Date(now).getHours()
  return h < 5 ? tr('Доброй ночи') : h < 12 ? tr('Доброе утро') : h < 18 ? tr('Добрый день') : tr('Добрый вечер')
}

/** Nearest level above and below the price. */
export function nearestLevels(levels: readonly number[], price: number): { above?: number; below?: number } {
  const above = levels.filter((l) => l > price).sort((a, b) => a - b)[0]
  const below = levels.filter((l) => l < price).sort((a, b) => b - a)[0]
  return { above, below }
}

/** Builds the briefing, or null when nothing worth saying happened or the break was short. */
export function buildBriefing(input: BriefInput): Briefing | null {
  const gap = input.now - input.last.at
  if (gap < BRIEF_MIN_GAP_MS) return null
  const lines: BriefLine[] = []

  for (const { alert, range } of input.missed) {
    const reached = alert.condition === 'above' ? range.high : range.low
    lines.push({
      id: `missed-${alert.id}`,
      label: tr('Алерт'),
      text: tr('{0} {1} {2} сработал, пока тебя не было. Цена доходила до {3}.{4}', alert.symbol, alert.condition === 'above' ? tr('выше') : tr('ниже'), formatPrice(alert.targetPrice), formatPrice(reached), alert.note ? tr(' Ты ставил его так: {0}', alert.note) : ''),
    })
  }

  const lastPrice = input.last.prices[input.symbol]
  if (lastPrice && input.price > 0) {
    lines.push({ id: 'price', label: input.symbol, text: tr('{0}, {1} с прошлого раза', formatPrice(input.price), pct(lastPrice, input.price)) })
  }

  if (input.totalUsd !== null && input.last.totalUsd && input.last.totalUsd > 0) {
    const diff = input.totalUsd - input.last.totalUsd
    const sign = diff >= 0 ? '+' : '−'
    lines.push({
      id: 'capital',
      label: tr('Капитал'),
      text: `$${formatPrice(Math.round(input.totalUsd))}, ${sign}$${formatPrice(Math.abs(Math.round(diff)))} (${pct(input.last.totalUsd, input.totalUsd)})`,
    })
  }

  const { above, below } = nearestLevels(input.levels, input.price)
  if (input.price > 0 && (above || below)) {
    const parts = [
      above ? tr('сверху {0} ({1})', formatPrice(above), pct(input.price, above)) : null,
      below ? tr('снизу {0} ({1})', formatPrice(below), pct(input.price, below)) : null,
    ].filter(Boolean)
    lines.push({ id: 'levels', label: tr('Уровни'), text: parts.join(', ') })
  }

  const plan = input.notes.find((n) => n.symbol === input.symbol && input.now - n.createdAt < PLAN_MAX_AGE_MS)
  if (plan) {
    const day = new Date(plan.createdAt).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long' })
    lines.push({ id: 'plan', label: tr('Твой план'), text: `${day}: ${plan.text}` })
  }

  if (lines.length === 0) return null
  return { title: tr('{0}. Тебя не было {1}.', greeting(input.now), away(gap)), lines }
}

/** Briefing as plain text, for handing it to the AI. */
export function briefingText(b: Briefing): string {
  return [b.title, ...b.lines.map((l) => `${l.label}: ${l.text}`)].join('\n')
}

/** Price range of a symbol since `fromMs`, from hourly candles. */
export async function fetchRangeSince(symbol: string, fromMs: number): Promise<Range | null> {
  const url = `${BINANCE_API}/klines?symbol=${getBinanceSymbol(symbol)}&interval=1h&startTime=${Math.floor(fromMs)}&limit=1000`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Klines ${res.status}`)
  const rows: unknown = await res.json()
  if (!Array.isArray(rows) || rows.length === 0) return null
  const highs = rows.map((r) => Number((r as unknown[])[2])).filter((n) => n > 0)
  const lows = rows.map((r) => Number((r as unknown[])[3])).filter((n) => n > 0)
  return highs.length && lows.length ? { high: Math.max(...highs), low: Math.min(...lows) } : null
}
