import type { AutoscaleInfo, IPrimitivePaneView, ISeriesPrimitive, ISeriesPrimitiveAxisView, Logical, SeriesAttachedParameter, Time } from 'lightweight-charts'
import { hasPoints, isAiDrawing } from '../agent/drawings'
import { COIN_NOTE, NOISE_NOTE } from '../agent/noise'
import type { CandleData, DrawingObject } from '../types'
import { accentHex } from '../portfolio/accent'
import { handlesOf, NOTE_CHARS } from './aiHit'
import { drawChalkCircle, drawTag, labelAlpha, measureTag, partialPolyline, type Pt } from './aiShapes'
import { bow, chalk, chalkArrow, chalkDoodle, chalkSegment, isDoodle, wobble, type Stroke } from './chalk'
import { indexAtTime } from './chartTime'
import { tr } from './i18n'

/**
 * Everything Lilith puts on the chart, drawn by the chart itself. It shares the candles' frame and
 * clip, so shapes cannot lag, flicker or drift while the chart moves; lines go under the candles,
 * words, arrows and pictures over them.
 */

type Alert = { targetPrice: number; condition: 'above' | 'below'; isActive: boolean }
type Size = { width: number; height: number }
type Focus = { selectedId: string | null; hoveredId: string | null }
type Box = { x: number; y: number; w: number; h: number }

const LAYERED: readonly DrawingObject['tool'][] = [
  'horizontal', 'rectangle', 'trendline', 'fibonacci', 'longPosition', 'shortPosition',
  'aiPath', 'aiCircle', 'aiLines', 'aiPoly', 'aiNote', 'aiDoodle',
]
/** Shapes painted over the candles: everything that points at one of them. */
const ON_TOP: readonly DrawingObject['tool'][] = ['aiPath', 'aiCircle', 'aiPoly', 'aiNote', 'aiDoodle', 'longPosition', 'shortPosition']
const REVEAL_MS: Partial<Record<DrawingObject['tool'], number>> = {
  trendline: 850, horizontal: 700, rectangle: 550, aiPath: 1400, aiCircle: 650, aiLines: 1100, aiPoly: 1300, aiNote: 900,
  aiDoodle: 900, fibonacci: 900, longPosition: 900, shortPosition: 900,
}
const CHALK = '#eeede6'
const BOARD = '#0a0a0a'
const CIRCLE_RX = 14
const CIRCLE_RY = 20
const DOT_RADIUS = 3.5
const HANDLE_RADIUS = 5
/** Room between a label and the edge of the plot. */
const EDGE = 12
const LABEL_LIFT = 15
const LINE_HEIGHT = 22
const ALERT_BACK = '#333333'
/** The level before its first touch: there, but not in colour. */
const HINT = 'rgba(238, 237, 230, 0.2)'
/** Levels further from the candles than this ratio belong to a mistake: never squash the chart for them. */
const MAX_PRICE_RATIO = 1.5
const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1]
const MAX_LABEL_NUDGES = 5
/** The backtest caveat under a forecast target: smaller and dimmer, so it reads as a footnote, not a second target. */
const CAVEAT_SIZE = 16
const CAVEAT_ALPHA = 0.6
const PATH_DOODLE_PX = 17
const PICTURE_DROP = 32
const TRADE_WORDS = { entry: tr('вход'), stop: tr('стоп'), take: tr('тейк') }

/** True for the shapes this layer draws; the overlay canvas draws the rest. */
export function isLayered(d: DrawingObject): boolean {
  return isAiDrawing(d) && LAYERED.includes(d.tool)
}

const easeOut = (t: number) => 1 - (1 - t) ** 3

function progressOf(d: DrawingObject, now: number): number {
  const duration = REVEAL_MS[d.tool]
  return d.animate && d.createdAt && duration ? Math.min(1, easeOut(Math.min(1, (now - d.createdAt) / duration))) : 1
}

const isPosition = (d: DrawingObject) => d.tool === 'longPosition' || d.tool === 'shortPosition'
const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/** Splits a note into lines a hand would write. */
export function wrapNote(text: string, width = NOTE_CHARS): string[] {
  return text.split(/\s+/).reduce<string[]>((lines, word) => {
    const last = lines[lines.length - 1]
    return last !== undefined && `${last} ${word}`.length <= width ? [...lines.slice(0, -1), `${last} ${word}`] : [...lines, word]
  }, [])
}

function pricesOf(d: DrawingObject): number[] {
  return [d.start.price, d.end.price, ...(d.points ?? []).map((p) => p.price), d.stopLoss, d.takeProfit].filter((p): p is number => typeof p === 'number' && p > 0)
}

export class AiLayer implements ISeriesPrimitive<Time> {
  private host: SeriesAttachedParameter<Time> | null = null
  private drawings: readonly DrawingObject[] = []
  private alerts: readonly Alert[] = []
  private candles: readonly CandleData[] = []
  private times: readonly number[] = []
  private focus: Focus = { selectedId: null, hoveredId: null }
  /** Prices of each shape when first seen: dragging one must never rescale the chart under the hand. */
  private readonly firstPrices = new Map<string, number[]>()

  constructor(private readonly format: (price: number) => string) {}

  attached(host: SeriesAttachedParameter<Time>): void {
    this.host = host
  }

  detached(): void {
    this.host = null
  }

  update(drawings: readonly DrawingObject[], alerts: readonly Alert[], candles: readonly CandleData[], times: readonly number[], focus: Focus): void {
    this.drawings = drawings.filter(isLayered)
    this.alerts = alerts.filter((a) => a.isActive)
    this.candles = candles
    this.times = times
    this.focus = focus
    for (const d of this.drawings) if (!this.firstPrices.has(d.id)) this.firstPrices.set(d.id, pricesOf(d))
    this.host?.requestUpdate()
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [
      { zOrder: () => 'bottom', renderer: () => ({ draw: (target) => target.useMediaCoordinateSpace(({ context, mediaSize }) => this.paint(context, mediaSize, false)) }) },
      { zOrder: () => 'top', renderer: () => ({ draw: (target) => target.useMediaCoordinateSpace(({ context, mediaSize }) => {
        this.paint(context, mediaSize, true)
        this.paintWords(context, mediaSize)
        this.paintHandles(context)
      }) }) },
    ]
  }

  /** Only alerts mark the price scale, in grey: a bell is not part of the drawing. */
  priceAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    return this.alerts.map((a) => ({
      coordinate: () => this.y(a.targetPrice) ?? -100,
      text: () => `${a.condition === 'above' ? '▲' : '▼'} ${this.format(a.targetPrice)}`,
      textColor: () => CHALK,
      backColor: () => ALERT_BACK,
    }))
  }

  /** While the last candle is on screen the scale also holds her levels; in the past it follows the candles alone. */
  autoscaleInfo(_from: Logical, to: Logical): AutoscaleInfo | null {
    if (!this.times.length || to < this.times.length - 1) return null
    const prices = this.drawings.flatMap((d) => this.firstPrices.get(d.id) ?? [])
    const last = this.candles[this.candles.length - 1]?.close ?? prices[0]
    const sane = prices.filter((p) => p > last / MAX_PRICE_RATIO && p < last * MAX_PRICE_RATIO)
    return sane.length ? { priceRange: { minValue: Math.min(...sane), maxValue: Math.max(...sane) } } : null
  }

  /** Where a time and a price stand on screen right now. */
  project = (time: number, price: number): Pt | null => {
    const x = this.x(time)
    const y = this.y(price)
    return x === null || y === null ? null : { x, y }
  }

  private x(time: number): number | null {
    const scale = this.host?.chart.timeScale()
    const zero = scale?.logicalToCoordinate(0 as Logical)
    const one = scale?.logicalToCoordinate(1 as Logical)
    if (zero === null || zero === undefined || one === null || one === undefined) return null
    return zero + indexAtTime(time, this.times) * (one - zero)
  }

  private y(price: number): number | null {
    return this.host?.series.priceToCoordinate(price) ?? null
  }

  private at(point: { time: number; price: number }): Pt | null {
    return this.project(point.time, point.price)
  }

  private path(d: DrawingObject): Pt[] {
    return (hasPoints(d) ? d.points ?? [] : [d.start, d.end]).map((p) => this.at(p)).filter((p): p is Pt => p !== null)
  }

  private strokeOf(d: DrawingObject): Stroke {
    const isHot = d.id === this.focus.hoveredId || d.id === this.focus.selectedId
    return {
      color: d.isRestyled ? d.style.lineColor : accentHex(),
      width: d.style.lineWidth + (isHot ? 1 : 0),
      dash: d.style.lineStyle === 1 ? [8, 6] : d.style.lineStyle === 2 ? [2, 5] : [],
    }
  }

  private paint(ctx: CanvasRenderingContext2D, size: Size, isTop: boolean): void {
    const now = Date.now()
    let isMoving = false
    for (const d of this.drawings) {
      if (ON_TOP.includes(d.tool) !== isTop) continue
      const progress = progressOf(d, now)
      if (progress < 1) isMoving = true
      ctx.save()
      this.paintShape(ctx, d, size, progress)
      ctx.restore()
    }
    if (isMoving) requestAnimationFrame(() => this.host?.requestUpdate())
  }

  private paintShape(ctx: CanvasRenderingContext2D, d: DrawingObject, size: Size, progress: number): void {
    const start = this.at(d.start)
    const end = this.at(d.end)
    if (!start || !end) return
    const stroke = this.strokeOf(d)
    switch (d.tool) {
      case 'horizontal': return this.paintLevel(ctx, d, start, size, progress, stroke)
      // Two plain edges: a coloured fill reads as a glow on the black board.
      case 'rectangle': return [start.y, end.y].forEach((y) => chalkSegment(ctx, { x: start.x, y }, { x: size.width, y }, stroke, progress, y))
      case 'trendline': return chalkSegment(ctx, start, end, stroke, progress)
      case 'aiCircle': return drawChalkCircle(ctx, start, CIRCLE_RX, CIRCLE_RY, progress, stroke.color, stroke.width)
      case 'aiLines': return this.paintPairs(ctx, d, stroke, progress)
      case 'aiPoly': return this.paintPoly(ctx, d, stroke, progress)
      case 'aiPath': return this.paintPath(ctx, d, stroke, progress)
      case 'aiNote': return this.paintNoteArrow(ctx, start, end, d, stroke, progress)
      case 'aiDoodle': {
        if (d.doodle && isDoodle(d.doodle)) chalkDoodle(ctx, d.doodle, start, Math.max(12, Math.min(110, Math.abs(end.y - start.y))), progress, stroke)
        return
      }
      case 'fibonacci': return this.paintFib(ctx, start, end, stroke, progress)
      default: return this.paintTrade(ctx, d, start, end, stroke, progress)
    }
  }

  /** Solid from the first touch on, a hint before it, a dot on every touch. */
  private paintLevel(ctx: CanvasRenderingContext2D, d: DrawingObject, start: Pt, size: Size, progress: number, stroke: Stroke): void {
    const from = Math.min(size.width, Math.max(0, start.x))
    ctx.strokeStyle = HINT
    ctx.lineWidth = 1
    ctx.setLineDash([3, 5])
    ctx.beginPath()
    ctx.moveTo(0, start.y)
    ctx.lineTo(from, start.y)
    ctx.stroke()
    chalkSegment(ctx, { x: from, y: start.y }, { x: size.width, y: start.y }, stroke, progress, d.start.price)
    ctx.fillStyle = stroke.color
    for (const touch of d.touches ?? []) {
      const p = this.at(touch)
      if (p && p.x <= from + (size.width - from) * progress) this.dot(ctx, p)
    }
  }

  private dot(ctx: CanvasRenderingContext2D, p: Pt): void {
    ctx.beginPath()
    ctx.arc(p.x, p.y, DOT_RADIUS, 0, Math.PI * 2)
    ctx.fill()
  }

  /** A triangle, wedge or channel: two lines, one after the other. */
  private paintPairs(ctx: CanvasRenderingContext2D, d: DrawingObject, stroke: Stroke, progress: number): void {
    const pts = this.path(d)
    for (let i = 0; i + 1 < pts.length; i += 2) {
      const own = Math.max(0, Math.min(1, progress * (pts.length / 2) - i / 2))
      if (own > 0) chalkSegment(ctx, pts[i], pts[i + 1], stroke, own, i + 3)
    }
  }

  private paintPoly(ctx: CanvasRenderingContext2D, d: DrawingObject, stroke: Stroke, progress: number): void {
    const pts = this.path(d)
    const shown = partialPolyline(pts, progress)
    for (let i = 1; i < shown.length; i += 1) chalk(ctx, wobble(shown[i - 1], shown[i], i), stroke)
    ctx.fillStyle = stroke.color
    if (d.pointLabels) pts.slice(0, shown.length).forEach((p) => this.dot(ctx, p))
    if (d.hasArrow && progress >= 1 && pts.length > 1) chalkArrow(ctx, pts[pts.length - 2], pts[pts.length - 1], stroke)
  }

  /** The forecast: leg by leg, a dot on every stop, an arrowhead and a small picture where it ends. */
  private paintPath(ctx: CanvasRenderingContext2D, d: DrawingObject, stroke: Stroke, progress: number): void {
    const pts = this.path(d)
    if (pts.length < 2) return
    const shown = partialPolyline(pts, progress)
    for (let i = 1; i < shown.length; i += 1) chalk(ctx, wobble(shown[i - 1], shown[i], i + 20), stroke)
    ctx.fillStyle = stroke.color
    pts.slice(1, Math.min(shown.length, pts.length) - 1).forEach((p) => this.dot(ctx, p))
    if (progress < 1) return
    const [before, tip] = pts.slice(-2)
    chalkArrow(ctx, before, tip, stroke, 17)
    if (!d.doodle || !isDoodle(d.doodle)) return
    const down = tip.y > before.y ? 1 : -1
    const own = d.animate && d.createdAt ? Math.min(1, (Date.now() - d.createdAt - 1300) / 700) : 1
    if (own > 0) chalkDoodle(ctx, d.doodle, { x: tip.x + 8, y: tip.y + down * PICTURE_DROP }, PATH_DOODLE_PX, own, { color: CHALK, width: 1.8 })
    if (own < 1) requestAnimationFrame(() => this.host?.requestUpdate())
  }

  /** Where the little picture at the end of a forecast stands, so no words are written over it. */
  private pictureBox(d: DrawingObject): Box[] {
    const [before, tip] = this.path(d).slice(-2)
    if (!tip || !d.doodle) return []
    const r = PATH_DOODLE_PX + 2
    return [{ x: tip.x + 8 - r, y: tip.y + (tip.y > before.y ? 1 : -1) * PICTURE_DROP - r, w: r * 2, h: r * 2 }]
  }

  private paintNoteArrow(ctx: CanvasRenderingContext2D, tip: Pt, words: Pt, d: DrawingObject, stroke: Stroke, progress: number): void {
    if (Math.hypot(tip.x - words.x, tip.y - words.y) < 24) return
    const lines = wrapNote(d.label ?? '').length
    const up = words.y < tip.y ? 1 : -1
    const from = { x: words.x, y: words.y + up * (lines * LINE_HEIGHT / 2 + 6) }
    const curve = bow(from, tip, from.x <= tip.x ? 0.28 : -0.28)
    const shown = partialPolyline(curve, progress)
    chalk(ctx, shown, { ...stroke, width: Math.max(1.6, stroke.width - 0.4) })
    if (progress >= 1) chalkArrow(ctx, curve[curve.length - 3], tip, stroke, 11)
  }

  private paintFib(ctx: CanvasRenderingContext2D, start: Pt, end: Pt, stroke: Stroke, progress: number): void {
    const now = this.x(this.times[this.times.length - 1] ?? 0) ?? 0
    const [left, right] = [Math.min(start.x, end.x), Math.max(start.x, end.x, now)]
    const words = Math.max(left, this.inset() + EDGE) + 4
    FIB_LEVELS.forEach((level) => {
      // 0% is where the move ended, 100% where it began.
      const y = end.y + (start.y - end.y) * level
      ctx.globalAlpha = level === 0.5 || level === 0.618 ? 1 : 0.5
      chalkSegment(ctx, { x: left, y }, { x: right, y }, { ...stroke, width: level === 0.618 ? stroke.width : 1.2 }, progress, level * 10)
      drawTag(ctx, `${Math.round(level * 1000) / 10}%`, words, y - 10, CHALK, labelAlpha(progress) * ctx.globalAlpha, 'left', Infinity, 15)
    })
    ctx.globalAlpha = 0.35
    chalk(ctx, wobble(start, end, 5), { color: CHALK, width: 1, dash: [4, 6] })
  }

  /** A trade as a coach sketches it: entry, where it is wrong, where it pays. No coloured boxes. */
  private paintTrade(ctx: CanvasRenderingContext2D, d: DrawingObject, start: Pt, end: Pt, stroke: Stroke, progress: number): void {
    const [entry, stop, take] = [d.entryPrice, d.stopLoss, d.takeProfit].map((p) => (p === undefined ? null : this.y(p)))
    if (entry === null || stop === null || take === null) return
    const line = (y: number, s: Stroke, part: number) => chalkSegment(ctx, { x: start.x, y }, { x: end.x, y }, s, Math.max(0, Math.min(1, progress * 3 - part)), y)
    line(entry, { color: CHALK, width: 2 }, 0)
    line(stop, { color: CHALK, width: 1.6, dash: [6, 6] }, 1)
    line(take, { ...stroke, width: 2.4 }, 2)
    if (progress < 1) return
    const x = start.x + (end.x - start.x) * 0.5
    chalk(ctx, wobble({ x, y: entry }, { x, y: take }, 7), stroke)
    chalkArrow(ctx, { x, y: entry }, { x, y: take }, stroke)
    const loss = { color: CHALK, width: 1.4 }
    chalk(ctx, wobble({ x: x - 22, y: entry }, { x: x - 22, y: stop }, 9), loss)
    chalkArrow(ctx, { x: x - 22, y: entry }, { x: x - 22, y: stop }, loss, 9)
  }

  private paintWords(ctx: CanvasRenderingContext2D, size: Size): void {
    const now = Date.now()
    const taken: Box[] = []
    const write = (text: string, x: number, y: number, color: string, alpha: number, flipY = y, font?: number, way?: -1 | 1) => {
      const w = measureTag(ctx, text, font)
      const left = Math.max(EDGE + this.inset(), Math.min(size.width - w - EDGE, x))
      const spots = [y, flipY, ...Array.from({ length: MAX_LABEL_NUDGES }, (_, i) => [-1, 1].filter((s) => !way || s === way).map((s) => y + s * (i + 1) * LINE_HEIGHT)).flat()]
      const boxAt = (cy: number): Box => ({ x: left, y: cy - LINE_HEIGHT / 2, w, h: LINE_HEIGHT })
      const spot = spots.find((cy) => !taken.some((b) => overlaps(b, boxAt(cy)))) ?? y
      taken.push(boxAt(spot))
      drawTag(ctx, text, left, spot, color, alpha, 'left', Infinity, font)
    }
    for (const d of this.drawings) if (d.tool === 'aiPath') taken.push(...this.pictureBox(d))
    // Notes stand where they were put; the other words step aside.
    const isNote = (d: DrawingObject) => Number(d.tool === 'aiNote')
    for (const d of [...this.drawings].sort((a, b) => isNote(b) - isNote(a))) {
      const alpha = labelAlpha(progressOf(d, now))
      if (d.tool === 'aiNote') this.writeNote(ctx, d, alpha, taken)
      else if (d.pointLabels) this.writePointNames(ctx, d, alpha)
      else if (isPosition(d)) this.writeTrade(d, alpha, write)
      else if (d.label || d.tool === 'aiPath') this.writeLabel(ctx, d, alpha, size, write)
    }
  }

  private writeNote(ctx: CanvasRenderingContext2D, d: DrawingObject, alpha: number, taken: Box[]): void {
    const p = this.at(d.end)
    if (!p || !d.label) return
    const lines = wrapNote(d.label)
    lines.forEach((text, i) => {
      const w = measureTag(ctx, text)
      const y = p.y + (i - (lines.length - 1) / 2) * LINE_HEIGHT
      taken.push({ x: p.x - w / 2, y: y - LINE_HEIGHT / 2, w, h: LINE_HEIGHT })
      drawTag(ctx, text, p.x - w / 2, y, CHALK, alpha)
    })
  }

  private writePointNames(ctx: CanvasRenderingContext2D, d: DrawingObject, alpha: number): void {
    const points = d.points ?? []
    points.forEach((spot, i) => {
      const p = this.at(spot)
      const name = d.pointLabels?.[i]
      if (!p || !name) return
      const isTop = spot.price >= (points[i - 1] ?? points[i + 1]).price
      drawTag(ctx, name, p.x - 10, p.y + (isTop ? -14 : 16), CHALK, alpha, 'left', Infinity, 18)
    })
  }

  private writeTrade(d: DrawingObject, alpha: number, write: Write): void {
    const right = this.at(d.end)
    if (!right || !d.entryPrice || !d.stopLoss || !d.takeProfit) return
    const pct = (p: number) => `${p > d.entryPrice! ? '+' : '−'}${Math.abs((p / d.entryPrice! - 1) * 100).toFixed(1)}%`
    const ratio = Math.abs(d.takeProfit - d.entryPrice) / Math.abs(d.entryPrice - d.stopLoss)
    const rows: [string, number, string][] = [
      [`${TRADE_WORDS.entry} ${this.format(d.entryPrice)}`, d.entryPrice, CHALK],
      [`${TRADE_WORDS.stop} ${pct(d.stopLoss)}`, d.stopLoss, CHALK],
      [`${TRADE_WORDS.take} ${pct(d.takeProfit)}, 1:${ratio.toFixed(1)}`, d.takeProfit, accentHex()],
    ]
    rows.forEach(([text, price, color]) => {
      const y = this.y(price)
      if (y !== null) write(text, right.x + 10, y, color, alpha, y, undefined, price > d.entryPrice! ? -1 : price < d.entryPrice! ? 1 : undefined)
    })
  }

  /** Words beside their own shape. A shape out of sight keeps quiet instead of piling words on the edge. */
  private writeLabel(ctx: CanvasRenderingContext2D, d: DrawingObject, alpha: number, size: Size, write: Write): void {
    const label = d.label ?? ''
    const isSeen = (y: number) => y > 0 && y < size.height
    if (d.tool === 'aiPath') {
      const pts = this.path(d)
      const tip = pts[pts.length - 1]
      const first = d.points?.[0]?.price ?? d.start.price
      if (!tip || !isSeen(tip.y)) return
      const move = (d.end.price / first - 1) * 100
      const text = `${label} ${move >= 0 ? '+' : '−'}${Math.abs(move).toFixed(1)}%`
      const y = tip.y + (move >= 0 ? -30 : 34)
      if (label) write(text, tip.x + 32, y, accentHex(), alpha)
      // Under the label, or with no label on the side away from the rocket or skull.
      const caveatY = label ? y + LINE_HEIGHT : tip.y + (move >= 0 ? 34 : -30)
      write(d.withinNoise ? NOISE_NOTE : COIN_NOTE, tip.x + 32, caveatY, CHALK, alpha * CAVEAT_ALPHA, undefined, CAVEAT_SIZE, label ? 1 : undefined)
      return
    }
    if (d.tool === 'aiLines' || d.tool === 'aiPoly') {
      const pts = this.path(d)
      if (pts.length < 2) return
      // Over the upper line, past its middle.
      const p = { x: pts[0].x + (pts[1].x - pts[0].x) * 0.55, y: pts[0].y + (pts[1].y - pts[0].y) * 0.55 }
      if (isSeen(p.y)) write(label, p.x, p.y - 22, CHALK, alpha)
      return
    }
    const y = this.y(d.tool === 'rectangle' ? Math.max(d.start.price, d.end.price) : d.start.price)
    if (y === null || !isSeen(y)) return
    if (d.tool !== 'horizontal') {
      const x = this.x(d.start.time)
      if (x !== null) write(label, x + 8, y - LABEL_LIFT, CHALK, alpha)
      return
    }
    // Beside the last candle that turned here, on the side the candles left free.
    const touch = d.touches?.[d.touches.length - 1]
    const x = this.x(touch?.time ?? d.start.time)
    if (x === null) return
    const candle = this.candles.find((c) => c.time === touch?.time)
    const lift = candle && candle.close > d.start.price ? LABEL_LIFT + 2 : -LABEL_LIFT
    const text = `${label} · ${this.format(d.start.price)}`
    write(text, x - measureTag(ctx, text) / 2, y + lift, CHALK, alpha, y - lift)
  }

  private paintHandles(ctx: CanvasRenderingContext2D): void {
    const d = this.drawings.find((x) => x.id === this.focus.selectedId)
    if (!d) return
    ctx.save()
    ctx.fillStyle = BOARD
    ctx.strokeStyle = CHALK
    ctx.lineWidth = 2
    for (const h of handlesOf(d, this.project)) {
      ctx.beginPath()
      ctx.arc(h.x, h.y, HANDLE_RADIUS, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
    ctx.restore()
  }

  private insetPx = 0
  private insetReadAt = 0
  /** How much of the plot Lilith's panel covers on the left; words keep out of there. */
  private inset(): number {
    const now = Date.now()
    if (now - this.insetReadAt > 400) {
      const element = this.host?.chart.chartElement()
      this.insetPx = element ? Number.parseFloat(getComputedStyle(element).getPropertyValue('--tb-inset')) || 0 : 0
      this.insetReadAt = now
    }
    return this.insetPx
  }
}

type Write = (text: string, x: number, y: number, color: string, alpha: number, flipY?: number, font?: number, way?: -1 | 1) => void
