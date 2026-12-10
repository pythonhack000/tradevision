import { tr } from '../utils/i18n'
import type { CandleData } from '../types'
import { analyzeChart } from '../services/chartAnalysis'
import { touchesOf } from './board'
import { formatPrice } from './format'
import { isWithinNoise } from './noise'

/** Candles needed before the built-in analyzer draws anything. */
export const MIN_CANDLES_FOR_BREAKDOWN = 30
const SWING_LOOKBACK = 30
const TREND = { bullish: tr('растёт'), bearish: tr('падает'), ranging: tr('во флэте') } as const

type Level = { price: number; touches: number }

function nearest(levels: readonly { price: number; touches: number }[], price: number, side: 'above' | 'below'): Level | null {
  const pool = levels.filter((l) => (side === 'above' ? l.price > price : l.price < price))
  if (pool.length === 0) return null
  return pool.reduce((best, l) => (Math.abs(l.price - price) < Math.abs(best.price - price) ? l : best))
}

function touches(n: number): string {
  return n > 1 ? tr('{0} касания', n) : tr('одно касание')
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
    dir === 'bullish' ? { prices: [price, price - (price - sup.price) * 0.5, res.price], text: tr('откат к середине и добивание сопротивления'), tag: tr('откат и рост') }
    : dir === 'bearish' ? { prices: [price, price + (res.price - price) * 0.5, sup.price], text: tr('отскок вверх и продолжение к поддержке'), tag: tr('отскок и вниз') }
    : { prices: [price, res.price, sup.price], text: tr('пила от сопротивления к поддержке'), tag: tr('пила в диапазоне') }
  const circle = dir === 'bearish' ? { price: swingHigh, tag: tr('отсюда продавили') } : { price: swingLow, tag: tr('тут выкупили') }
  const breaks = dir === 'bearish'
    ? { condition: 'above' as const, price: res.price, text: tr('закрепление выше {0}', formatPrice(res.price)) }
    : { condition: 'below' as const, price: sup.price, text: tr('закрепление ниже {0}', formatPrice(sup.price)) }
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
  const touchCount = (level: Level) => touches(Math.max(1, touchesOf(candles, level.price).length))
  return [
    tr('**{0} {1}: рынок {2}**, сила тренда {3}%.', symbol, timeframe, TREND[p.dir], p.strength),
    '',
    tr('- **Сопротивление {0}**: {1}', formatPrice(p.res.price), touchCount(p.res)),
    tr('- **Поддержка {0}**: {1}', formatPrice(p.sup.price), touchCount(p.sup)),
    tr('- **Ключевая свеча {0}**: {1}', formatPrice(p.circle.price), p.circle.tag),
    '',
    tr('**Сценарий**: {0}.', p.path.text),
    tr('**Что его ломает**: {0}.', p.breaks.text),
    ...(isWithinNoise(candles, p.price, p.path.prices[p.path.prices.length - 1])
      ? ['', tr('**Честно**: цель ближе одного ATR, это ход внутри обычной свечи. В бэктесте такие прогнозы попадают в 49%, как монетка. Это урок чтения графика, не сигнал.')]
      : []),
    '',
    tr('[DRAW:HORIZONTAL:{0}:сопротивление, {1}]', fx(p.res.price), touchCount(p.res)),
    tr('[DRAW:HORIZONTAL:{0}:поддержка, {1}]', fx(p.sup.price), touchCount(p.sup)),
    `[DRAW:CIRCLE:${fx(p.circle.price)}:${p.circle.tag}]`,
    `[DRAW:PATH:${p.path.prices.map(fx).join(':')}:${p.path.tag}]`,
  ].join('\n')
}

/** The same read, told step by step for a beginner; the last step draws the line that says "plan broken". */
export function localLesson(candles: readonly CandleData[], symbol: string): string | null {
  const p = plan(candles)
  if (!p) return null
  const who = p.dir === 'bearish' ? tr('продавцы') : tr('покупатели')
  return [
    tr('Урок по {0}, пять шагов.', symbol),
    tr('Шаг 1: Сначала найди свечу, где рынок развернулся. Тут {0} показали силу. [DRAW:CIRCLE:{1}:{2}]', who, fx(p.circle.price), p.circle.tag),
    tr('Шаг 2: Над ценой сопротивление {0}: здесь рост уже останавливался, {1}. [DRAW:HORIZONTAL:{2}:сопротивление]', formatPrice(p.res.price), touches(p.res.touches), fx(p.res.price)),
    tr('Шаг 3: Под ценой поддержка {0}: здесь падение ловили покупатели. [DRAW:HORIZONTAL:{1}:поддержка]', formatPrice(p.sup.price), fx(p.sup.price)),
    tr('Шаг 4: Рынок сейчас {0}. Самый вероятный путь: {1}. [DRAW:PATH:{2}:{3}]', TREND[p.dir], p.path.text, p.path.prices.map(fx).join(':'), p.path.tag),
    tr('Шаг 5: План ломается, если будет {0}. Вот эта черта. [DRAW:HORIZONTAL:{1}:план мёртв]', p.breaks.text, fx(p.breaks.price)),
  ].join('\n')
}
