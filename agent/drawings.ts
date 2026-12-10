import type { CandleData, DrawingObject, DrawingStyle } from '../types'
import type { AgentCommand } from './commands'
import { accentHex } from '../portfolio/accent'
import { touchesOf } from './board'
import { isWithinNoise } from './noise'

/** AI shapes span the last N candles so they sit where the user is looking. */
const SPAN_CANDLES = 30
/** The whole scenario path fits in this many bars right of the last candle (the chart keeps 20 empty). */
export const PROJECTION_BARS = 16
/** A scenario line is the answer to "where does price go", so it reads above every other AI stroke. */
const PATH_LINE_WIDTH = 3
/** How far back a circle looks for the candle whose high or low matches the price. */
const CIRCLE_LOOKBACK = 120
export const MIN_CANDLES_TO_DRAW = 5
export const AI_DRAWING_PREFIX = 'ai_'

/** Candles are white and grey, so everything Lilith draws is in the accent or it drowns in them. */
function baseStyle(): DrawingStyle {
  const accent = accentHex()
  return { lineColor: accent, lineWidth: 2, lineStyle: 0, fillColor: accent, fillOpacity: 0.2, fillEnabled: true, showLabel: true, fontSize: 12 }
}
/** Marks past this many stop explaining the level and start cluttering it. */
const MAX_TOUCH_MARKS = 5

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

/** Shapes whose geometry lives in `points`: start/end only mirror the first and last point. */
export function hasPoints(d: DrawingObject): boolean {
  return d.tool === 'aiPath' || d.tool === 'brush'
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
    case 'HORIZONTAL': {
      // The line starts at the first candle that touched it: that candle is the reason it exists.
      const touches = touchesOf(candles, command.value).slice(-MAX_TOUCH_MARKS).map((c) => ({ time: c.time, price: command.value }))
      return {
        id: newId('h'), tool: 'horizontal', value: command.value, style: baseStyle(), ...anim, ...label, touches,
        start: { time: touches[0]?.time ?? first, price: command.value }, end: { time: last, price: command.value },
      }
    }
    case 'ZONE': {
      // Demand: solid border and a brighter fill; supply: dashed border. One colour, two readings.
      const isSupply = command.zoneType === 'SUPPLY'
      return {
        id: newId('z'), tool: 'rectangle', ...anim, ...label,
        style: { ...baseStyle(), lineWidth: 1.5, lineStyle: isSupply ? 1 : 0, fillOpacity: isSupply ? 0.12 : 0.18 },
        start: { time: first, price: command.priceTop }, end: { time: last, price: command.priceBottom },
      }
    }
    case 'TRENDLINE':
      return {
        id: newId('t'), tool: 'trendline', style: { ...baseStyle() }, ...anim, ...label,
        start: { time: first, price: command.startPrice }, end: { time: last, price: command.endPrice },
      }
    case 'PATH': {
      const step = candles.length > 1 ? (last - candles[0].time) / (candles.length - 1) : 60
      const barsPerLeg = PROJECTION_BARS / Math.max(1, command.prices.length - 1)
      const points = command.prices.map((price, i) => ({ time: last + Math.round(i * barsPerLeg) * step, price }))
      return {
        id: newId('s'), tool: 'aiPath', points, ...anim, ...label,
        style: { ...baseStyle(), lineWidth: PATH_LINE_WIDTH },
        start: points[0], end: points[points.length - 1],
        withinNoise: isWithinNoise(candles, command.prices[0], command.prices[command.prices.length - 1]),
      }
    }
    case 'CIRCLE': {
      const candle = nearestExtreme(candles, command.price)
      const at = { time: candle.time, price: command.price }
      return { id: newId('c'), tool: 'aiCircle', style: { ...baseStyle() }, ...anim, ...label, start: at, end: at }
    }
    case 'SIGNAL': {
      const recent = candles[Math.max(0, candles.length - 10)].time
      return {
        id: newId('p'), tool: command.side === 'long' ? 'longPosition' : 'shortPosition', ...anim,
        style: { ...baseStyle(), showLabel: true, fontSize: 10 },
        start: { time: recent, price: command.entry }, end: { time: last, price: command.stopLoss },
        entryPrice: command.entry, stopLoss: command.stopLoss, takeProfit: command.takeProfit,
        positionSide: command.side,
      }
    }
  }
}

/** Lowest and highest price among the AI's drawings, so the chart can scale to show all of them. */
export function aiPriceRange(drawings: readonly DrawingObject[]): { min: number; max: number } | null {
  const prices = drawings.filter(isAiDrawing).flatMap((d) => [
    d.start.price,
    d.end.price,
    ...(d.points ?? []).map((p) => p.price),
    ...[d.value, d.entryPrice, d.stopLoss, d.takeProfit].filter((p): p is number => typeof p === 'number'),
  ]).filter((p) => Number.isFinite(p) && p > 0)
  if (!prices.length) return null
  return { min: Math.min(...prices), max: Math.max(...prices) }
}
