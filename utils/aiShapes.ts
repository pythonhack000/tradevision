/**
 * Canvas drawing for the AI's chalkboard annotations: scenario paths with an arrowhead,
 * hand-drawn circles and label tags. Pure geometry is exported for tests.
 */

export type Pt = { x: number; y: number }

const HAND_FONT = '700 20px Caveat, "Segoe Print", cursive'
/** Board colour behind letters, so handwriting reads over busy candles. */
const BOARD_HALO = 'rgba(10, 10, 10, 0.92)'
const HALO_WIDTH = 5
/** Radians; a slight upward slant like chalk on a wall. */
const HAND_TILT = -0.03
const ARROW_SIZE = 11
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
    ctx.strokeStyle = withAlpha(color, Math.min(1, 0.25 + pass * 0.3))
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

/**
 * The AI's handwriting on the board: chalk-coloured script with a halo in the board colour so it
 * stays readable over candles, tilted a hair like a hand writing on a wall. Anchored left or right at x.
 */
export function drawLabel(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, alpha = 1, align: 'left' | 'right' = 'left') {
  if (!text || alpha <= 0) return
  ctx.save()
  ctx.globalAlpha = Math.min(1, alpha)
  ctx.font = HAND_FONT
  ctx.textBaseline = 'middle'
  ctx.textAlign = align
  ctx.translate(x, y)
  ctx.rotate(HAND_TILT)
  ctx.lineJoin = 'round'
  ctx.lineWidth = HALO_WIDTH
  ctx.strokeStyle = BOARD_HALO
  ctx.strokeText(text, 0, 0)
  ctx.fillStyle = color
  ctx.fillText(text, 0, 0)
  ctx.restore()
}

/** Labels appear in the second half of a shape's chalk animation. */
export function labelAlpha(progress: number): number {
  return Math.max(0, Math.min(1, (progress - 0.5) * 2))
}
