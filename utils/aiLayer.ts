import type { AutoscaleInfo, IPrimitivePaneView, ISeriesPrimitive, ISeriesPrimitiveAxisView, Logical, SeriesAttachedParameter, Time } from 'lightweight-charts'
import { hasPoints, isAiDrawing } from '../agent/drawings'
import { COIN_NOTE, NOISE_NOTE } from '../agent/noise'
import type { DrawingObject } from '../types'
import { accentHex } from '../portfolio/accent'
import { drawChalkCircle, drawChalkPolyline, drawProjection, drawTag, labelAlpha, stackLabels, TAG_GAP, type Pt } from './aiShapes'
import { indexAtTime } from './chartTime'

/**
 * Everything Lilith puts on the chart, drawn by the chart itself. It shares the candles' frame and
 * clip, so shapes cannot lag, flicker or drift while the chart moves; lines go under the candles and
 * words over them.
 */

type Alert = { targetPrice: number; condition: 'above' | 'below'; isActive: boolean }
type Size = { width: number; height: number }

const LAYERED: readonly DrawingObject['tool'][] = ['horizontal', 'rectangle', 'trendline', 'aiPath', 'aiCircle']
const REVEAL_MS: Partial<Record<DrawingObject['tool'], number>> = { trendline: 850, horizontal: 700, rectangle: 550, aiPath: 1400, aiCircle: 650 }
const CHALK = '#eeede6'
const CIRCLE_RX = 14
const CIRCLE_RY = 20
const DOT_RADIUS = 3.5
/** Room between a label and the edge of the plot. */
const EDGE = 12
const LABEL_LIFT = 14
/** Between the last candle and the words beside it. */
const LABEL_GAP = 16
const ALERT_BACK = '#333333'
/** The level before its first touch: there, but not in colour. */
const HINT = 'rgba(238, 237, 230, 0.2)'
/** Levels further from the candles than this ratio belong to a mistake: never squash the chart for them. */
const MAX_PRICE_RATIO = 1.5

/** True for the shapes this layer draws; the overlay canvas draws the rest. */
export function isLayered(d: DrawingObject): boolean {
  return isAiDrawing(d) && LAYERED.includes(d.tool)
}

const easeOut = (t: number) => 1 - (1 - t) ** 3

function progressOf(d: DrawingObject, now: number): number {
  const duration = REVEAL_MS[d.tool]
  return d.animate && d.createdAt && duration ? Math.min(1, easeOut(Math.min(1, (now - d.createdAt) / duration))) : 1
}

export class AiLayer implements ISeriesPrimitive<Time> {
  private host: SeriesAttachedParameter<Time> | null = null
  private drawings: readonly DrawingObject[] = []
  private alerts: readonly Alert[] = []
  private times: readonly number[] = []

  constructor(private readonly format: (price: number) => string) {}

  attached(host: SeriesAttachedParameter<Time>): void {
    this.host = host
  }

  detached(): void {
    this.host = null
  }

  update(drawings: readonly DrawingObject[], alerts: readonly Alert[], times: readonly number[]): void {
    this.drawings = drawings.filter(isLayered)
    this.alerts = alerts.filter((a) => a.isActive)
    this.times = times
    this.host?.requestUpdate()
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [
      { zOrder: () => 'bottom', renderer: () => ({ draw: (target) => target.useMediaCoordinateSpace(({ context, mediaSize }) => this.paintLines(context, mediaSize)) }) },
      { zOrder: () => 'top', renderer: () => ({ draw: (target) => target.useMediaCoordinateSpace(({ context, mediaSize }) => this.paintWords(context, mediaSize)) }) },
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
    const prices = this.drawings.flatMap((d) => [d.start.price, d.end.price, ...(d.points ?? []).map((p) => p.price)])
    const last = this.drawings.find((d) => d.tool === 'aiPath')?.start.price ?? prices[0]
    const sane = prices.filter((p) => p > last / MAX_PRICE_RATIO && p < last * MAX_PRICE_RATIO)
    return sane.length ? { priceRange: { minValue: Math.min(...sane), maxValue: Math.max(...sane) } } : null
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
    const x = this.x(point.time)
    const y = this.y(point.price)
    return x === null || y === null ? null : { x, y }
  }

  private path(d: DrawingObject): Pt[] {
    return (hasPoints(d) ? d.points ?? [] : [d.start, d.end]).map((p) => this.at(p)).filter((p): p is Pt => p !== null)
  }

  private paintLines(ctx: CanvasRenderingContext2D, size: Size): void {
    const now = Date.now()
    const color = accentHex()
    let isMoving = false
    ctx.save()
    for (const d of this.drawings) {
      const progress = progressOf(d, now)
      if (progress < 1) isMoving = true
      const start = this.at(d.start)
      const end = this.at(d.end)
      if (!start || !end) continue
      if (d.tool === 'horizontal') this.paintLevel(ctx, d, start, size, progress, color)
      else if (d.tool === 'rectangle') {
        // Two plain edges: a coloured fill reads as a glow on the black board.
        this.paintEdges(ctx, start, end, size, progress, color)
      } else if (d.tool === 'trendline') {
        const tip = { x: start.x + (end.x - start.x) * progress, y: start.y + (end.y - start.y) * progress }
        drawChalkPolyline(ctx, [start, tip], color, 2)
      } else if (d.tool === 'aiCircle') drawChalkCircle(ctx, start, CIRCLE_RX, CIRCLE_RY, progress, color, 2)
      else drawProjection(ctx, this.path(d), progress, color, 3)
    }
    ctx.restore()
    if (isMoving) requestAnimationFrame(() => this.host?.requestUpdate())
  }

  private paintEdges(ctx: CanvasRenderingContext2D, start: Pt, end: Pt, size: Size, progress: number, color: string): void {
    ctx.strokeStyle = color
    ctx.lineWidth = 1.5
    const to = start.x + (size.width - start.x) * progress
    for (const y of [start.y, end.y]) {
      ctx.beginPath()
      ctx.moveTo(start.x, y)
      ctx.lineTo(to, y)
      ctx.stroke()
    }
  }

  /** Solid from the first touch on, a hint before it, a dot on every touch. */
  private paintLevel(ctx: CanvasRenderingContext2D, d: DrawingObject, start: Pt, size: Size, progress: number, color: string): void {
    const from = Math.min(size.width, Math.max(0, start.x))
    const to = from + (size.width - from) * progress
    ctx.strokeStyle = HINT
    ctx.lineWidth = 1
    ctx.setLineDash([3, 5])
    ctx.beginPath()
    ctx.moveTo(0, start.y)
    ctx.lineTo(from, start.y)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.strokeStyle = color
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(from, start.y)
    ctx.lineTo(to, start.y)
    ctx.stroke()
    ctx.fillStyle = color
    for (const touch of d.touches ?? []) {
      const p = this.at(touch)
      if (!p || p.x > to) continue
      ctx.beginPath()
      ctx.arc(p.x, p.y, DOT_RADIUS, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  private paintWords(ctx: CanvasRenderingContext2D, size: Size): void {
    const now = Date.now()
    const tags = this.drawings.flatMap((d) => {
      const tag = this.wordsOf(d, size)
      return tag ? [{ ...tag, alpha: labelAlpha(progressOf(d, now)) }] : []
    })
    const ys = stackLabels(tags.map((t) => t.y), TAG_GAP)
    tags.forEach((t, i) => drawTag(ctx, t.text, t.x, Math.min(size.height - EDGE, ys[i]), t.color, t.alpha, 'left', size.width - EDGE))
    const forecast = this.drawings.find((d) => d.tool === 'aiPath')
    if (forecast) this.paintNote(ctx, forecast.withinNoise ? NOISE_NOTE : COIN_NOTE, size)
  }

  /**
   * The words for one shape, written beside it in the empty space after the last candle, so they ride
   * along with the chart. A level out of sight keeps an arrow.
   */
  private wordsOf(d: DrawingObject, size: Size): { text: string; x: number; y: number; color: string } | null {
    if (!d.label || d.tool === 'aiCircle') return null
    const lastCandle = this.x(this.times[this.times.length - 1] ?? 0)
    const price = d.tool === 'rectangle' ? Math.max(d.start.price, d.end.price) : d.end.price
    const y = this.y(price)
    if (y === null || lastCandle === null) return null
    const x = Math.max(EDGE, lastCandle + LABEL_GAP)
    if (d.tool === 'aiPath') {
      const from = d.points?.[0]?.price ?? d.start.price
      const move = ((price - from) / from) * 100
      return { text: `${d.label} ${move >= 0 ? '+' : '−'}${Math.abs(move).toFixed(1)}%`, x, y: this.keepInside(y + LABEL_LIFT, size), color: accentHex() }
    }
    const away = y < 0 ? '↑ ' : y > size.height ? '↓ ' : ''
    return { text: `${away}${d.label} · ${this.format(price)}`, x, y: this.keepInside(y - LABEL_LIFT, size), color: CHALK }
  }

  private keepInside(y: number, size: Size): number {
    return Math.min(size.height - EDGE * 2, Math.max(EDGE * 2, y))
  }

  private paintNote(ctx: CanvasRenderingContext2D, text: string, size: Size): void {
    ctx.save()
    ctx.font = '12px Inter, sans-serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = 'rgba(238, 237, 230, 0.5)'
    ctx.fillText(text, EDGE, size.height - EDGE)
    ctx.restore()
  }
}
