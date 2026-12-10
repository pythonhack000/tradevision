import type { Pt } from './aiShapes'

/** Chalk strokes for Lilith's drawings: an unsteady hand, a second dusty pass, no glow. */

/** Distance between the points the hand wobbles at. */
const WOBBLE_STEP = 26
const WOBBLE_PX = 1.5

/** Stable noise in -0.5..0.5: the same point always wobbles the same way, so nothing shimmers. */
const noise = (seed: number) => {
  const s = Math.sin(seed * 127.1) * 43758.5453
  return s - Math.floor(s) - 0.5
}

/** A straight segment as a hand would draw it. */
export function wobble(a: Pt, b: Pt, seed = 1): Pt[] {
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  const steps = Math.max(1, Math.round(length / WOBBLE_STEP))
  const nx = length ? -(b.y - a.y) / length : 0
  const ny = length ? (b.x - a.x) / length : 0
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps
    const off = i === 0 || i === steps ? 0 : noise(seed + i) * WOBBLE_PX * 2
    return { x: a.x + (b.x - a.x) * t + nx * off, y: a.y + (b.y - a.y) * t + ny * off }
  })
}

function trace(ctx: CanvasRenderingContext2D, pts: readonly Pt[], dx = 0, dy = 0): void {
  ctx.beginPath()
  ctx.moveTo(pts[0].x + dx, pts[0].y + dy)
  // Curves through the midpoints: corners of the wobble would read as a broken line.
  for (let i = 1; i < pts.length - 1; i += 1) {
    ctx.quadraticCurveTo(pts[i].x + dx, pts[i].y + dy, (pts[i].x + pts[i + 1].x) / 2 + dx, (pts[i].y + pts[i + 1].y) / 2 + dy)
  }
  const end = pts[pts.length - 1]
  ctx.lineTo(end.x + dx, end.y + dy)
  ctx.stroke()
}

export type Stroke = { color: string; width: number; dash?: readonly number[] }

/** One chalk line through the points: a firm pass and a thin dusty one beside it. */
export function chalk(ctx: CanvasRenderingContext2D, pts: readonly Pt[], stroke: Stroke): void {
  if (pts.length < 2) return
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = stroke.color
  ctx.lineWidth = stroke.width
  ctx.setLineDash([...(stroke.dash ?? [])])
  trace(ctx, pts)
  if (!stroke.dash?.length) {
    ctx.globalAlpha *= 0.45
    ctx.lineWidth = Math.max(0.7, stroke.width * 0.4)
    ctx.setLineDash([23, 4, 41, 2, 13, 6])
    trace(ctx, pts, 0.8, stroke.width * 0.75)
  }
  ctx.restore()
}

export function chalkSegment(ctx: CanvasRenderingContext2D, a: Pt, b: Pt, stroke: Stroke, progress = 1, seed = 1): void {
  chalk(ctx, wobble(a, { x: a.x + (b.x - a.x) * progress, y: a.y + (b.y - a.y) * progress }, seed), stroke)
}

/** An open two-stroke arrowhead, the way people draw one. */
export function chalkArrow(ctx: CanvasRenderingContext2D, from: Pt, to: Pt, stroke: Stroke, size = 13): void {
  const angle = Math.atan2(to.y - from.y, to.x - from.x)
  for (const side of [-0.5, 0.5]) {
    chalk(ctx, [{ x: to.x - size * Math.cos(angle + side), y: to.y - size * Math.sin(angle + side) }, to], { ...stroke, dash: [] })
  }
}

/** A curved arrow: the points of a quadratic curve that bows to one side. */
export function bow(a: Pt, b: Pt, bend = 0.22): Pt[] {
  const mid = { x: (a.x + b.x) / 2 - (b.y - a.y) * bend, y: (a.y + b.y) / 2 + (b.x - a.x) * bend }
  const steps = 14
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps
    return {
      x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * mid.x + t ** 2 * b.x,
      y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * mid.y + t ** 2 * b.y,
    }
  })
}

type Line = readonly (readonly [number, number])[]
const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, n = 16): Line =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as const
  })
const TAU = Math.PI * 2

/** Little drawings as pen strokes in a -1..1 box. */
export const DOODLES = {
  skull: [
    [...arc(0, -0.25, 0.8, 0.72, Math.PI * 0.8, Math.PI * 2.2, 22), [0.42, 0.45], [0.42, 0.85], [-0.42, 0.85], [-0.42, 0.45], [-0.65, 0.17]],
    arc(-0.32, -0.15, 0.2, 0.22, 0, TAU), arc(0.32, -0.15, 0.2, 0.22, 0, TAU),
    [[0, 0.1], [-0.1, 0.3], [0.1, 0.3], [0, 0.1]], [[-0.15, 0.55], [-0.15, 0.85]], [[0.15, 0.55], [0.15, 0.85]],
  ],
  rocket: [
    [[0, -1], [0.32, -0.6], [0.36, 0.35], [-0.36, 0.35], [-0.32, -0.6], [0, -1]],
    arc(0, -0.3, 0.15, 0.15, 0, TAU), [[-0.36, 0], [-0.7, 0.5], [-0.36, 0.35]], [[0.36, 0], [0.7, 0.5], [0.36, 0.35]],
    [[-0.2, 0.45], [-0.12, 0.8], [0, 0.55], [0.1, 1], [0.2, 0.45]],
  ],
  crown: [[[-0.9, 0.6], [-0.95, -0.4], [-0.45, 0.1], [0, -0.75], [0.45, 0.1], [0.95, -0.4], [0.9, 0.6], [-0.9, 0.6]], [[-0.85, 0.38], [0.85, 0.38]]],
  bomb: [arc(-0.1, 0.25, 0.65, 0.65, 0, TAU, 24), [[0.35, -0.22], [0.5, -0.5], [0.75, -0.55]], [[0.75, -0.9], [0.8, -0.65]], [[1, -0.75], [0.85, -0.6]], [[1, -0.4], [0.85, -0.5]]],
  fire: [[[0, 1], [-0.65, 0.65], [-0.6, 0.05], [-0.25, -0.3], [-0.2, -0.9], [0.3, -0.35], [0.35, -0.05], [0.5, -0.25], [0.7, 0.25], [0.55, 0.75], [0, 1]], [[0, 0.95], [-0.2, 0.6], [0.05, 0.25], [0.25, 0.65], [0, 0.95]]],
  money: [arc(0, 0, 0.95, 0.95, 0, TAU, 28), [...arc(0, -0.25, 0.3, 0.25, -0.4, -Math.PI * 1.5, 12), ...arc(0, 0.25, 0.3, 0.25, -Math.PI / 2, Math.PI * 0.9, 12)], [[0, -0.75], [0, 0.75]]],
} satisfies Record<string, readonly Line[]>
export type DoodleName = keyof typeof DOODLES
export const isDoodle = (name: string): name is DoodleName => Object.hasOwn(DOODLES, name)

/** Draws a doodle stroke by stroke as `progress` goes 0..1. */
export function chalkDoodle(ctx: CanvasRenderingContext2D, name: DoodleName, c: Pt, size: number, progress: number, stroke: Stroke): void {
  const lines = DOODLES[name] as readonly Line[]
  const shown = progress * lines.length
  lines.forEach((line, i) => {
    const part = Math.min(1, shown - i)
    if (part <= 0) return
    const count = Math.max(2, Math.ceil(line.length * part))
    chalk(ctx, line.slice(0, count).map(([x, y]) => ({ x: c.x + x * size, y: c.y + y * size })), stroke)
  })
}
