import { touchesOf } from '../agent/board'
import type { CandleData, DrawingObject } from '../types'
import type { Pt } from './aiShapes'

/** Picking up and moving Lilith's shapes. Pure geometry: the chart passes in its own coordinates. */
export type AiPart = 'start' | 'end' | 'body' | 'tp' | 'sl' | 'entry' | 'point'
export type AiHit = { id: string; part: AiPart; pointIndex?: number }
type Project = (time: number, price: number) => Pt | null
type Spot = { time: number; price: number }

const HANDLE_PX = 12
const LINE_PX = 8
const CIRCLE_PX = 22
const MAX_TOUCH_MARKS = 5

const isPosition = (d: DrawingObject) => d.tool === 'longPosition' || d.tool === 'shortPosition'
const near = (a: Pt, b: Pt, px: number) => Math.hypot(a.x - b.x, a.y - b.y) <= px

function nearSegment(p: Pt, a: Pt, b: Pt): boolean {
  const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2)) : 0
  return near(p, { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) }, LINE_PX)
}

/** The grips of a shape, in the order they are tried. */
export function handlesOf(d: DrawingObject, project: Project): (Pt & { part: AiPart; pointIndex?: number })[] {
  const grip = (spot: Spot, part: AiPart, pointIndex?: number) => {
    const p = project(spot.time, spot.price)
    return p ? [{ ...p, part, ...(pointIndex === undefined ? {} : { pointIndex }) }] : []
  }
  if (d.tool === 'horizontal' || d.tool === 'aiCircle') return []
  if (d.tool === 'aiPath' || d.tool === 'aiLines' || d.tool === 'aiPoly') return (d.points ?? []).flatMap((p, i) => grip(p, 'point', i))
  if (d.tool === 'rectangle') return [...grip(d.start, 'start'), ...grip({ time: d.start.time, price: d.end.price }, 'end')]
  if (d.tool === 'aiDoodle') return grip(d.end, 'end')
  if (isPosition(d)) {
    const at = (price: number | undefined, part: AiPart) => (price === undefined ? [] : grip({ time: d.end.time, price }, part))
    return [...at(d.takeProfit, 'tp'), ...at(d.stopLoss, 'sl'), ...at(d.entryPrice, 'entry')]
  }
  if (d.tool === 'aiNote' && d.start.time === d.end.time && d.start.price === d.end.price) return []
  return [...grip(d.start, 'start'), ...grip(d.end, 'end')]
}

/** How wide and tall the words of a note are, roughly. */
export const NOTE_CHARS = 20
const NOTE_CHAR_PX = 8.4
const NOTE_LINE_PX = 22

function bodyPart(d: DrawingObject, p: Pt, project: Project): AiPart | null {
  const a = project(d.start.time, d.start.price)
  const b = project(d.end.time, d.end.price)
  if (!a || !b) return null
  const touches = (spots: readonly Spot[], step: 1 | 2) => {
    const pts = spots.map((s) => project(s.time, s.price))
    return pts.some((q, i) => i > 0 && (step === 1 || i % 2 === 1) && q && pts[i - 1] && nearSegment(p, pts[i - 1]!, q))
  }
  switch (d.tool) {
    case 'horizontal': return Math.abs(p.y - a.y) <= LINE_PX ? 'body' : null
    case 'rectangle': return p.x >= a.x && (Math.abs(p.y - a.y) <= LINE_PX || Math.abs(p.y - b.y) <= LINE_PX) ? 'body' : null
    case 'trendline': return nearSegment(p, a, b) ? 'body' : null
    case 'aiCircle': return near(p, a, CIRCLE_PX) ? 'body' : null
    case 'aiDoodle': return near(p, a, Math.max(HANDLE_PX, Math.abs(b.y - a.y))) ? 'body' : null
    case 'aiPath':
    case 'aiPoly': return touches(d.points ?? [], 1) ? 'body' : null
    case 'aiLines': return touches(d.points ?? [], 2) ? 'body' : null
    case 'fibonacci': {
      return p.x >= Math.min(a.x, b.x) && [0, 0.382, 0.5, 0.618, 1].some((l) => Math.abs(p.y - (a.y + (b.y - a.y) * l)) <= LINE_PX) ? 'body' : null
    }
    case 'aiNote': {
      const length = d.label?.length ?? 0
      const half = (Math.min(length, NOTE_CHARS) * NOTE_CHAR_PX) / 2
      const tall = Math.ceil(length / NOTE_CHARS) * NOTE_LINE_PX
      // Dragging the words keeps the arrow on its candle.
      return Math.abs(p.x - b.x) <= half && Math.abs(p.y - b.y) <= tall / 2 + 4 ? 'end' : nearSegment(p, a, b) ? 'body' : null
    }
    default: {
      if (!isPosition(d)) return null
      const part = ([['tp', d.takeProfit], ['sl', d.stopLoss], ['entry', d.entryPrice]] as const).find(([, price]) => {
        const y = price === undefined ? null : project(d.start.time, price)?.y
        return y !== null && y !== undefined && Math.abs(p.y - y) <= LINE_PX && p.x >= a.x && p.x <= b.x
      })
      return part ? part[0] : null
    }
  }
}

/** What is under the pointer: first the grips of the selected shape, then the topmost shape. */
export function hitAi(drawings: readonly DrawingObject[], p: Pt, selectedId: string | null, project: Project): AiHit | null {
  const selected = drawings.find((d) => d.id === selectedId)
  const grip = selected && handlesOf(selected, project).find((h) => near(p, h, HANDLE_PX))
  if (selected && grip) return { id: selected.id, part: grip.part, ...(grip.pointIndex === undefined ? {} : { pointIndex: grip.pointIndex }) }
  for (const d of [...drawings].reverse()) {
    const part = bodyPart(d, p, project)
    if (part) return { id: d.id, part }
  }
  return null
}

/** The shape after its part was dragged from one spot to another. `d` is the shape as the drag began. */
export function moveAi(d: DrawingObject, hit: Pick<AiHit, 'part' | 'pointIndex'>, from: Spot, to: Spot, candles: readonly CandleData[]): Partial<DrawingObject> {
  const dt = to.time - from.time
  const dp = to.price - from.price
  const shift = (s: Spot): Spot => ({ time: s.time + dt, price: s.price + dp })
  const mine = { isMine: true, animate: false } as const
  const price = (p: number | undefined) => (p === undefined ? undefined : p + dp)
  if (d.tool === 'horizontal') {
    const value = d.start.price + dp
    // The dots follow: the level shows which candles really turned at its new price.
    const touches = touchesOf(candles, value).slice(-MAX_TOUCH_MARKS).map((c) => ({ time: c.time, price: value }))
    return { ...mine, value, touches, start: { time: touches[0]?.time ?? d.start.time, price: value }, end: { ...d.end, price: value } }
  }
  if (isPosition(d)) {
    if (hit.part === 'tp') return { ...mine, takeProfit: price(d.takeProfit) }
    if (hit.part === 'sl') return { ...mine, stopLoss: price(d.stopLoss), end: { ...d.end, price: d.end.price + dp } }
    return { ...mine, start: shift(d.start), end: shift(d.end), entryPrice: price(d.entryPrice), stopLoss: price(d.stopLoss), takeProfit: price(d.takeProfit) }
  }
  if (hit.part === 'point' && d.points) {
    const points = d.points.map((s, i) => (i === hit.pointIndex ? shift(s) : s))
    return { ...mine, points, start: points[0], end: points[points.length - 1] }
  }
  if (hit.part === 'start') return { ...mine, start: shift(d.start) }
  if (hit.part === 'end') return { ...mine, end: shift(d.end) }
  const points = d.points?.map(shift)
  return { ...mine, start: points ? points[0] : shift(d.start), end: points ? points[points.length - 1] : shift(d.end), ...(points ? { points } : {}) }
}
