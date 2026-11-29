/**
 * Hand-drawn strokes for the brush tool: corner-cutting smoothing, a width that
 * follows hand speed like a marker, and tapered ends.
 */

export interface Point {
  x: number;
  y: number;
}

const MIN_WIDTH_RATIO = 0.35;
const MAX_WIDTH_RATIO = 1.3;
const TAPER_POINTS = 5;
/** Segment length (px) at which the line reaches its thinnest. */
const FAST_SEGMENT_PX = 24;

/** Chaikin corner cutting; keeps the first and last point. */
export function chaikin(points: readonly Point[], iterations = 2): Point[] {
  if (points.length < 3) return [...points];
  let current: Point[] = [...points];
  for (let n = 0; n < iterations; n += 1) {
    const next: Point[] = [current[0]];
    for (let i = 0; i < current.length - 1; i += 1) {
      const a = current[i];
      const b = current[i + 1];
      next.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
      next.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
    }
    next.push(current[current.length - 1]);
    current = next;
  }
  return current;
}

/** Width per point: thinner where the hand moved fast, tapered at both ends. */
export function strokeWidths(points: readonly Point[], baseWidth: number): number[] {
  const count = points.length;
  return points.map((p, i) => {
    const prev = points[Math.max(0, i - 1)];
    const speed = Math.min(1, Math.hypot(p.x - prev.x, p.y - prev.y) / FAST_SEGMENT_PX);
    const bySpeed = MAX_WIDTH_RATIO - (MAX_WIDTH_RATIO - MIN_WIDTH_RATIO) * speed;
    const fromEdge = Math.min(i, count - 1 - i);
    const taper = Math.min(1, 0.45 + (0.55 * fromEdge) / TAPER_POINTS);
    const ratio = Math.max(MIN_WIDTH_RATIO, Math.min(MAX_WIDTH_RATIO, bySpeed * taper));
    return baseWidth * ratio;
  });
}

/** Width steps (px) one stroke run may span before a new run starts. */
const WIDTH_STEP = 0.5;

export type WidthRun = { from: number; to: number; width: number };

/**
 * Groups segments (point i-1 -> i, indexed by their start point) into runs of near-equal width.
 * Each run is stroked as one path: one stroke per tiny segment left round-cap beads on every joint.
 */
export function widthRuns(widths: readonly number[], step = WIDTH_STEP): WidthRun[] {
  const runs: WidthRun[] = [];
  const quantize = (w: number) => Math.round(w / step) * step;
  for (let i = 1; i < widths.length; i += 1) {
    const width = quantize((widths[i - 1] + widths[i]) / 2);
    const last = runs[runs.length - 1];
    if (last && last.width === width) runs[runs.length - 1] = { ...last, to: i };
    else runs.push({ from: i - 1, to: i, width });
  }
  return runs;
}

/** Strokes a smoothed, variable-width path with the context's current stroke style. */
export function strokeFreehand(ctx: CanvasRenderingContext2D, raw: readonly Point[], baseWidth: number): void {
  if (raw.length < 2) return;
  const points = chaikin(raw, 2);
  const widths = strokeWidths(points, Math.max(1, baseWidth) * 1.4);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const run of widthRuns(widths)) {
    ctx.lineWidth = run.width;
    ctx.beginPath();
    ctx.moveTo(points[run.from].x, points[run.from].y);
    for (let i = run.from + 1; i <= run.to; i += 1) ctx.lineTo(points[i].x, points[i].y);
    ctx.stroke();
  }
  ctx.restore();
}
