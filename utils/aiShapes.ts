/**
 * Canvas drawing for the AI's chalkboard annotations: scenario projections, hand-drawn circles
 * and readable label tags. Pure geometry is exported for tests.
 */

export type Pt = { x: number; y: number }

const ARROW_SIZE = 16
/** Chalk passes per stroke; later passes are more opaque and thinner. */
const CHALK_PASSES = 3
/** A hand-drawn circle overshoots its start a little before lifting the chalk. */
const CIRCLE_OVERSHOOT = 1.12

export function polylineLength(pts: readonly Pt[]): number {
  let total = 0
  for (let i = 1; i < pts.length; i += 1) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)
  return total
}

/** The first `progress` share (0..1) of a polyline, measured along its length. */
export function partialPolyline(pts: readonly Pt[], progress: number): Pt[] {
  if (pts.length < 2 || progress >= 1) return [...pts]
  if (progress <= 0) return [pts[0]]
  let remaining = polylineLength(pts) * progress
  const out: Pt[] = [pts[0]]
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1]
    const b = pts[i]
    const seg = Math.hypot(b.x - a.x, b.y - a.y)
    if (seg >= remaining) {
      const t = seg === 0 ? 0 : remaining / seg
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
      return out
    }
    out.push(b)
    remaining -= seg
  }
  return out
}

/** Stable pseudo-random jitter: the same point wobbles the same way every frame, so nothing shimmers. */
function jitter(seed: number): number {
  const s = Math.sin(seed * 12.9898) * 43758.5453
  return (s - Math.floor(s) - 0.5) * 1.6
}

function withAlpha(hex: string, alpha: number): string {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6)
  const n = parseInt(full, 16)
  if (Number.isNaN(n)) return hex
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

/** A polyline drawn like chalk: a few slightly offset passes instead of one clean line. */
export function drawChalkPolyline(ctx: CanvasRenderingContext2D, pts: readonly Pt[], color: string, width: number) {
  if (pts.length < 2) return
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.setLineDash([])
  for (let pass = 0; pass < CHALK_PASSES; pass += 1) {
    ctx.beginPath()
    pts.forEach((p, i) => {
      const x = p.x + jitter(i * 7 + pass * 31)
      const y = p.y + jitter(i * 13 + pass * 17)
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.strokeStyle = withAlpha(color, Math.min(1, 0.45 + pass * 0.3))
    ctx.lineWidth = Math.max(0.8, width + 0.6 - pass * 0.6)
    ctx.stroke()
  }
  ctx.restore()
}

export function drawArrowHead(ctx: CanvasRenderingContext2D, from: Pt, to: Pt, color: string) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x)
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(to.x, to.y)
  ctx.lineTo(to.x - ARROW_SIZE * Math.cos(angle - Math.PI / 7), to.y - ARROW_SIZE * Math.sin(angle - Math.PI / 7))
  ctx.lineTo(to.x - ARROW_SIZE * Math.cos(angle + Math.PI / 7), to.y - ARROW_SIZE * Math.sin(angle + Math.PI / 7))
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
  ctx.restore()
}

/** A loose hand-drawn ellipse that grows around its centre as `progress` goes 0..1. */
export function drawChalkCircle(ctx: CanvasRenderingContext2D, c: Pt, rx: number, ry: number, progress: number, color: string, width: number) {
  const sweep = Math.PI * 2 * CIRCLE_OVERSHOOT * Math.max(0, Math.min(1, progress))
  const steps = Math.max(2, Math.round(48 * (sweep / (Math.PI * 2))))
  const start = -Math.PI * 0.6
  const pts: Pt[] = []
  for (let i = 0; i <= steps; i += 1) {
    const a = start + (sweep * i) / steps
    // The radius drifts outward a touch along the stroke, like a real hand closing a loop.
    const drift = 1 + 0.08 * (i / steps)
    pts.push({ x: c.x + Math.cos(a) * rx * drift, y: c.y + Math.sin(a) * ry * drift })
  }
  drawChalkPolyline(ctx, pts, color, width)
}

/** Labels appear in the second half of a shape's chalk animation. */
export function labelAlpha(progress: number): number {
  return Math.max(0, Math.min(1, (progress - 0.5) * 2))
}

/** Clean UI font for tags: handwriting was pretty but hard to read over candles. */
const TAG_FONT = '600 12px Inter, system-ui, sans-serif'
const TAG_PAD_X = 7
const TAG_HEIGHT = 20
const TAG_RADIUS = 4
const TAG_BG = 'rgba(10, 10, 10, 0.9)'
/** Vertical room one tag needs so neighbours never overlap. */
export const TAG_GAP = TAG_HEIGHT + 4

/**
 * Moves label centres apart so none are closer than `gap`, keeping each one as near its anchor as
 * possible. Returns the new y for every input, in input order.
 */
export function stackLabels(ys: readonly number[], gap: number): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y)
  const placed: number[] = new Array(ys.length)
  let previous = -Infinity
  for (const { y, i } of order) {
    const at = Math.max(y, previous + gap)
    placed[i] = at
    previous = at
  }
  return placed
}

/**
 * The fan of likely prices around a scenario path: a point at "now" that widens to `spread` px
 * above and below the final target. Upper edge forward, lower edge back, ready to fill.
 */
export function projectionCone(pts: readonly Pt[], spread: number): Pt[] {
  if (pts.length < 2) return [...pts]
  const t = (i: number) => i / (pts.length - 1)
  const upper = pts.map((p, i) => ({ x: p.x, y: p.y - spread * t(i) }))
  const lower = pts.map((p, i) => ({ x: p.x, y: p.y + spread * t(i) })).reverse()
  return [...upper, ...lower]
}

/** A readable tag: dark pill with a border in the shape's colour. Anchored left or right at x, centred on y. */
export function drawTag(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, alpha = 1, align: 'left' | 'right' = 'left') {
  if (!text || alpha <= 0) return
  ctx.save()
  ctx.globalAlpha = Math.min(1, alpha)
  ctx.font = TAG_FONT
  const width = ctx.measureText(text).width + TAG_PAD_X * 2
  const left = align === 'left' ? x : x - width
  ctx.beginPath()
  ctx.roundRect(left, y - TAG_HEIGHT / 2, width, TAG_HEIGHT, TAG_RADIUS)
  ctx.fillStyle = TAG_BG
  ctx.fill()
  ctx.lineWidth = 1
  ctx.strokeStyle = withAlpha(color, 0.7)
  ctx.stroke()
  ctx.fillStyle = color
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillText(text, left + TAG_PAD_X, y + 0.5)
  ctx.restore()
}

/** Scenario path: a soft cone of likely prices, a glowing line, a dot on every target and the arrow. */
export function drawProjection(ctx: CanvasRenderingContext2D, pts: readonly Pt[], progress: number, color: string, width: number) {
  if (pts.length < 2) return
  const visible = partialPolyline(pts, progress)
  const spread = Math.min(40, Math.max(10, Math.abs(pts[pts.length - 1].y - pts[0].y) * 0.25))
  ctx.save()
  ctx.globalAlpha = Math.min(1, progress)
  const cone = projectionCone(pts, spread)
  ctx.beginPath()
  cone.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
  ctx.closePath()
  ctx.fillStyle = withAlpha(color, 0.1)
  ctx.fill()
  ctx.restore()

  ctx.save()
  ctx.shadowColor = color
  ctx.shadowBlur = 12
  drawChalkPolyline(ctx, visible, color, width)
  ctx.restore()

  const reached = visible.length
  ctx.save()
  for (let i = 1; i < Math.min(reached, pts.length); i += 1) {
    ctx.beginPath()
    ctx.arc(pts[i].x, pts[i].y, 3.5, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
  }
  ctx.restore()
  if (progress >= 1) drawArrowHead(ctx, pts[pts.length - 2], pts[pts.length - 1], color)
}
