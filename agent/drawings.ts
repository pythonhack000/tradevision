import type { CandleData, DrawingObject, DrawingStyle } from '../types'
import type { AgentCommand } from './commands'
import { accentHex } from '../portfolio/accent'

/** AI shapes span the last N candles so they sit where the user is looking. */
const SPAN_CANDLES = 30
/** Each leg of a scenario path reaches this many bars further into the future. */
const BARS_PER_LEG = 8
/** How far back a circle looks for the candle whose high or low matches the price. */
const CIRCLE_LOOKBACK = 120
export const MIN_CANDLES_TO_DRAW = 5
export const AI_DRAWING_PREFIX = 'ai_'

/** Warm chalk white, matching --chalk in index.html. */
const CHALK = '#eeede6'

const BASE_STYLE: DrawingStyle = {
  lineColor: CHALK, lineWidth: 2, lineStyle: 0, fillColor: CHALK,
  fillOpacity: 0.2, fillEnabled: true, showLabel: true, fontSize: 12,
}

type DrawCommand = Extract<AgentCommand, { type: 'HORIZONTAL' | 'ZONE' | 'TRENDLINE' | 'SIGNAL' | 'PATH' | 'CIRCLE' }>

const DRAW_TYPES: readonly AgentCommand['type'][] = ['HORIZONTAL', 'ZONE', 'TRENDLINE', 'SIGNAL', 'PATH', 'CIRCLE']

export function isDrawCommand(c: AgentCommand): c is DrawCommand {
  return DRAW_TYPES.includes(c.type)
}

/** Candle whose high or low sits closest to the price, among the recent ones. */
export function nearestExtreme(candles: readonly CandleData[], price: number): CandleData {
  const recent = candles.slice(-CIRCLE_LOOKBACK)
  return recent.reduce((best, c) => {
    const d = Math.min(Math.abs(c.high - price), Math.abs(c.low - price))
    const bestD = Math.min(Math.abs(best.high - price), Math.abs(best.low - price))
    return d < bestD ? c : best
  }, recent[0])
}

export function isAiDrawing(d: DrawingObject): boolean {
  return d.id.startsWith(AI_DRAWING_PREFIX)
}

function newId(tag: string): string {
  return `${AI_DRAWING_PREFIX}${tag}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
}

/** Builds the chart object for a draw command, or null when there are too few candles to anchor it. */
export function buildDrawing(command: DrawCommand, candles: readonly CandleData[], now = Date.now()): DrawingObject | null {
  if (candles.length < MIN_CANDLES_TO_DRAW) return null
  const last = candles[candles.length - 1].time
  const first = candles[Math.max(0, candles.length - SPAN_CANDLES)].time
  const anim = { createdAt: now, animate: true }
  const label = 'label' in command && command.label ? { label: command.label } : {}

  switch (command.type) {
    case 'HORIZONTAL':
      return {
        id: newId('h'), tool: 'horizontal', value: command.value, style: { ...BASE_STYLE }, ...anim, ...label,
        start: { time: first, price: command.value }, end: { time: last, price: command.value },
      }
    case 'ZONE': {
      const color = command.zoneType === 'SUPPLY' ? '#666666' : '#999999'
      return {
        id: newId('z'), tool: 'rectangle', ...anim, ...label,
        style: { ...BASE_STYLE, lineColor: color, fillColor: color, fillOpacity: 0.15 },
        start: { time: first, price: command.priceTop }, end: { time: last, price: command.priceBottom },
      }
    }
    case 'TRENDLINE':
      return {
        id: newId('t'), tool: 'trendline', style: { ...BASE_STYLE }, ...anim, ...label,
        start: { time: first, price: command.startPrice }, end: { time: last, price: command.endPrice },
      }
    case 'PATH': {
      const step = candles.length > 1 ? (last - candles[0].time) / (candles.length - 1) : 60
      const points = command.prices.map((price, i) => ({ time: last + i * BARS_PER_LEG * step, price }))
      const accent = accentHex()
      return {
        id: newId('s'), tool: 'aiPath', points, ...anim, ...label,
        style: { ...BASE_STYLE, lineColor: accent, fillColor: accent },
        start: points[0], end: points[points.length - 1],
      }
    }
    case 'CIRCLE': {
      const candle = nearestExtreme(candles, command.price)
      const at = { time: candle.time, price: command.price }
      return { id: newId('c'), tool: 'aiCircle', style: { ...BASE_STYLE }, ...anim, ...label, start: at, end: at }
    }
    case 'SIGNAL': {
      const recent = candles[Math.max(0, candles.length - 10)].time
      return {
        id: newId('p'), tool: command.side === 'long' ? 'longPosition' : 'shortPosition', ...anim,
        style: { ...BASE_STYLE, showLabel: true, fontSize: 10 },
        start: { time: recent, price: command.entry }, end: { time: last, price: command.stopLoss },
        entryPrice: command.entry, stopLoss: command.stopLoss, takeProfit: command.takeProfit,
        positionSide: command.side,
      }
    }
  }
}
