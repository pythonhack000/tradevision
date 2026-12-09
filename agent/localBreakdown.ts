import type { CandleData } from '../types'
import { analyzeChart } from '../services/chartAnalysis'
import { formatPrice } from './format'
import { isWithinNoise } from './noise'

/** Candles needed before the built-in analyzer draws anything. */
export const MIN_CANDLES_FOR_BREAKDOWN = 30
const SWING_LOOKBACK = 30
const TREND = { bullish: 'растёт', bearish: 'падает', ranging: 'во флэте' } as const

type Level = { price: number; touches: number }

function nearest(levels: readonly { price: number; touches: number }[], price: number, side: 'above' | 'below'): Level | null {
  const pool = levels.filter((l) => (side === 'above' ? l.price > price : l.price < price))
  if (pool.length === 0) return null
  return pool.reduce((best, l) => (Math.abs(l.price - price) < Math.abs(best.price - price) ? l : best))
}

function touches(n: number): string {
  return n > 1 ? `${n} касания` : 'одно касание'
}

export type Plan = {
  price: number
  dir: 'bullish' | 'bearish' | 'ranging'
  strength: number
  res: Level
  sup: Level
  circle: { price: number; tag: string }
  path: { prices: number[]; text: string; tag: string }
  breaks: { condition: 'above' | 'below'; price: number; text: string }
}

/** The read of the chart both the breakdown and the lesson are written from. Exported for the backtest. */
export function plan(candles: readonly CandleData[]): Plan | null {
  if (candles.length < MIN_CANDLES_FOR_BREAKDOWN) return null
  const a = analyzeChart([...candles])
  const price = candles[candles.length - 1].close
  const recent = candles.slice(-SWING_LOOKBACK)
  const swingHigh = Math.max(...recent.map((c) => c.high))
  const swingLow = Math.min(...recent.map((c) => c.low))
  const res = nearest(a.levels.resistance, price, 'above') ?? { price: swingHigh, touches: 1 }
  const sup = nearest(a.levels.support, price, 'below') ?? { price: swingLow, touches: 1 }
  const dir = a.trend.direction
  const path =
    dir === 'bullish' ? { prices: [price, price - (price - sup.price) * 0.5, res.price], text: 'откат к середине и добивание сопротивления', tag: 'откат и рост' }
    : dir === 'bearish' ? { prices: [price, price + (res.price - price) * 0.5, sup.price], text: 'отскок вверх и продолжение к поддержке', tag: 'отскок и вниз' }
    : { prices: [price, res.price, sup.price], text: 'пила от сопротивления к поддержке', tag: 'пила в диапазоне' }
  const circle = dir === 'bearish' ? { price: swingHigh, tag: 'отсюда продавили' } : { price: swingLow, tag: 'тут выкупили' }
  const breaks = dir === 'bearish'
    ? { condition: 'above' as const, price: res.price, text: `закрепление выше ${formatPrice(res.price)}` }
    : { condition: 'below' as const, price: sup.price, text: `закрепление ниже ${formatPrice(sup.price)}` }
  return { price, dir, strength: a.trend.strength, res, sup, circle, path, breaks }
}

const fx = (n: number) => n.toFixed(2)

/**
 * A real chart breakdown for the built-in analyzer: the nearest strong levels, the swing that matters,
 * and a scenario path, all as chalk commands with labels.
 */
export function localBreakdown(candles: readonly CandleData[], symbol: string, timeframe: string): string | null {
  const p = plan(candles)
  if (!p) return null
  return [
    `**${symbol} ${timeframe}: рынок ${TREND[p.dir]}**, сила тренда ${p.strength}%.`,
    '',
    `- **Сопротивление ${formatPrice(p.res.price)}**: ${touches(p.res.touches)}`,
    `- **Поддержка ${formatPrice(p.sup.price)}**: ${touches(p.sup.touches)}`,
    `- **Ключевая свеча ${formatPrice(p.circle.price)}**: ${p.circle.tag}`,
    '',
    `**Сценарий**: ${p.path.text}.`,
    `**Что его ломает**: ${p.breaks.text}.`,
    ...(isWithinNoise(candles, p.price, p.path.prices[p.path.prices.length - 1])
      ? ['', '**Честно**: цель ближе одного ATR, это ход внутри обычной свечи. В бэктесте такие прогнозы попадают в 49%, как монетка. Это урок чтения графика, не сигнал.']
      : []),
    '',
    `[DRAW:HORIZONTAL:${fx(p.res.price)}:сопротивление, ${touches(p.res.touches)}]`,
    `[DRAW:HORIZONTAL:${fx(p.sup.price)}:поддержка, ${touches(p.sup.touches)}]`,
    `[DRAW:CIRCLE:${fx(p.circle.price)}:${p.circle.tag}]`,
    `[DRAW:PATH:${p.path.prices.map(fx).join(':')}:${p.path.tag}]`,
  ].join('\n')
}

/** The same read, told step by step for a beginner; the last step sets the alert that says "plan broken". */
export function localLesson(candles: readonly CandleData[], symbol: string): string | null {
  const p = plan(candles)
  if (!p) return null
  const who = p.dir === 'bearish' ? 'продавцы' : 'покупатели'
  return [
    `Урок по ${symbol}, пять шагов.`,
    `Шаг 1: Сначала найди свечу, где рынок развернулся. Тут ${who} показали силу. [DRAW:CIRCLE:${fx(p.circle.price)}:${p.circle.tag}]`,
    `Шаг 2: Над ценой сопротивление ${formatPrice(p.res.price)}: здесь рост уже останавливался, ${touches(p.res.touches)}. [DRAW:HORIZONTAL:${fx(p.res.price)}:сопротивление]`,
    `Шаг 3: Под ценой поддержка ${formatPrice(p.sup.price)}: здесь падение ловили покупатели. [DRAW:HORIZONTAL:${fx(p.sup.price)}:поддержка]`,
    `Шаг 4: Рынок сейчас ${TREND[p.dir]}. Самый вероятный путь: ${p.path.text}. [DRAW:PATH:${p.path.prices.map(fx).join(':')}:${p.path.tag}]`,
    `Шаг 5: План ломается при ${p.breaks.text}. Не гадай: ставлю алерт, он сам скажет. [ALERT:${p.breaks.condition === 'above' ? 'ABOVE' : 'BELOW'}:${fx(p.breaks.price)}:сценарий из урока сломан]`,
  ].join('\n')
}
