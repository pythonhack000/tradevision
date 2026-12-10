import rough from 'roughjs'
import type { Drawable, Options } from 'roughjs/bin/core'
import type { Kind } from '../data/types'

/** A doodle is drawn in a 120 by 120 box and stands on its bottom edge. */
export const DOODLE_BOX = 120

/** `body` is board-coloured fill that hides what stands behind; the rest are chalk strokes. */
export type Stroke = { d: string; width: number; isBody: boolean }
type Pt = [number, number]

const BOARD = 'board'
const CHALK = 'chalk'
const gen = rough.generator()
const BASE: Options = { roughness: 1.1, bowing: 1.2, strokeWidth: 1.7, stroke: CHALK, seed: 7 }
const solid: Options = { ...BASE, fill: BOARD, fillStyle: 'solid' }
const bare: Options = { ...BASE, stroke: 'none', fill: BOARD, fillStyle: 'solid' }
const shade: Options = { ...BASE, fill: CHALK, fillStyle: 'hachure', hachureGap: 6, hachureAngle: -50, fillWeight: 0.9 }

/** A shape with chalk hatching that still hides what is behind it. */
const hatched = (pts: Pt[]): Drawable[] => [gen.polygon(pts, bare), gen.polygon(pts, shade)]
const box = (x: number, y: number, w: number, h: number): Drawable => gen.polygon([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], solid)
const line = (x1: number, y1: number, x2: number, y2: number): Drawable => gen.line(x1, y1, x2, y2, BASE)
const path = (d: string, options: Options = solid): Drawable => gen.path(d, options)

const house = () => [
  box(84, 22, 13, 30),
  box(18, 58, 84, 62),
  ...hatched([[8, 60], [60, 12], [112, 60]]),
  box(52, 84, 20, 36),
  box(27, 72, 17, 17), line(35, 72, 35, 89), line(27, 80, 44, 80),
  box(80, 72, 15, 17),
]

const ingot = (x: number, y: number) => [
  gen.polygon([[x, y], [x + 6, y - 22], [x + 32, y - 22], [x + 38, y]], solid),
  line(x + 11, y - 15, x + 26, y - 15),
]
const ingots = () => [
  ...ingot(0, 120), ...ingot(41, 120), ...ingot(82, 120),
  ...ingot(20, 97), ...ingot(61, 97),
  ...ingot(41, 74),
]

const coin = (cx: number, y: number) => [
  path(`M ${cx - 27} ${y - 10} L ${cx - 27} ${y} A 27 8 0 0 0 ${cx + 27} ${y} L ${cx + 27} ${y - 10} Z`),
  gen.ellipse(cx, y - 10, 54, 16, solid),
]
const coins = () => [
  ...[112, 101, 90, 79, 68].flatMap((y) => coin(30, y)),
  ...[112, 101].flatMap((y) => coin(88, y)),
  gen.circle(84, 52, 56, solid),
  gen.circle(84, 52, 46, BASE),
  path('M 77 38 L 77 66 M 73 38 L 87 38 C 95 38 95 51 87 51 L 77 51 M 87 51 C 97 51 97 66 87 66 L 73 66 M 82 33 L 82 38 M 82 66 L 82 71', BASE),
]

const cashStack = () => [
  gen.polygon([[6, 82], [28, 58], [116, 58], [96, 82]], solid),
  gen.polygon([[96, 82], [116, 58], [116, 96], [96, 120]], solid),
  box(6, 82, 90, 38),
  line(8, 92, 95, 91), line(8, 101, 95, 102), line(8, 111, 95, 110),
  box(42, 82, 18, 38),
  gen.ellipse(62, 70, 26, 13, BASE),
]

const globe = () => [
  line(60, 100, 60, 114), line(34, 118, 86, 118),
  path('M 22 30 A 52 52 0 0 0 100 84', BASE),
  gen.circle(64, 52, 78, solid),
  gen.ellipse(64, 52, 34, 78, BASE),
  line(26, 52, 103, 52), line(33, 32, 96, 32), line(33, 72, 96, 72),
]

const candle = (x: number, top: number, bottom: number, isSolid: boolean) => {
  const pts: Pt[] = [[x, top], [x + 17, top], [x + 17, bottom], [x, bottom]]
  return [line(x + 8, top - 14, x + 8, bottom + 11), ...(isSolid ? hatched(pts) : [gen.polygon(pts, solid)])]
}
const candles = () => [
  line(6, 8, 6, 118), line(6, 118, 116, 118),
  ...candle(18, 76, 102, true), ...candle(42, 64, 82, false), ...candle(66, 46, 76, true), ...candle(92, 24, 56, true),
]

const car = () => [
  path('M 4 104 L 4 84 C 6 76 14 74 24 73 L 38 52 C 41 48 44 47 50 47 L 76 47 C 82 47 85 49 89 54 L 101 72 C 112 74 116 78 116 86 L 116 104 Z'),
  path('M 33 73 L 43 56 C 44 54 46 54 49 54 L 59 54 L 59 73 Z'),
  path('M 65 54 L 75 54 C 79 54 81 55 83 58 L 92 73 L 65 73 Z'),
  line(62, 80, 70, 80), line(5, 86, 13, 86), line(108, 86, 115, 86),
  gen.circle(30, 106, 28, solid), gen.circle(30, 106, 11, BASE),
  gen.circle(90, 106, 28, solid), gen.circle(90, 106, 11, BASE),
]

const shop = () => [
  box(14, 54, 92, 66),
  box(24, 22, 72, 14),
  ...hatched([[6, 60], [20, 36], [100, 36], [114, 60]]),
  path('M 6 60 A 9 8 0 0 0 24 60 A 9 8 0 0 0 42 60 A 9 8 0 0 0 60 60 A 9 8 0 0 0 78 60 A 9 8 0 0 0 96 60 A 9 8 0 0 0 114 60', BASE),
  box(68, 80, 24, 40), box(24, 80, 34, 24),
]

const crate = () => [
  gen.polygon([[18, 66], [36, 48], [108, 48], [90, 66]], solid),
  gen.polygon([[90, 66], [108, 48], [108, 102], [90, 120]], solid),
  box(18, 66, 72, 54),
  line(18, 66, 90, 120), line(90, 66, 18, 120),
]

const ballAndChain = () => [
  gen.ellipse(8, 112, 16, 10, BASE), gen.ellipse(21, 108, 10, 16, BASE), gen.ellipse(33, 111, 16, 10, BASE), gen.ellipse(45, 106, 10, 16, BASE),
  gen.circle(80, 84, 72, bare),
  gen.circle(80, 84, 72, { ...shade, hachureGap: 8 }),
  box(72, 42, 16, 9),
]

const DRAWINGS: Record<Kind, () => Drawable[]> = {
  realEstate: house, metals: ingots, crypto: coins, cash: cashStack, forex: globe,
  stocks: candles, vehicle: car, business: shop, other: crate, debt: ballAndChain,
}

function toStrokes(drawable: Drawable): Stroke[] {
  return gen.toPaths(drawable).flatMap((p): Stroke[] => {
    if (p.fill === BOARD) return [{ d: p.d, width: 0, isBody: true }]
    return p.stroke === CHALK ? [{ d: p.d, width: p.strokeWidth, isBody: false }] : []
  })
}

const cache = new Map<Kind, Stroke[]>()

/** The chalk drawing that stands for a kind of asset. */
export function doodle(kind: Kind): Stroke[] {
  const hit = cache.get(kind)
  if (hit) return hit
  const strokes = DRAWINGS[kind]().flatMap(toStrokes)
  cache.set(kind, strokes)
  return strokes
}

/** A hand-drawn line through the points, as SVG path data. */
export function chalkLine(points: readonly Pt[], roughness = 0.9): string {
  if (points.length < 2) return ''
  return gen.toPaths(gen.linearPath([...points], { ...BASE, roughness, bowing: 0.6 }))[0].d
}

/** Diagonal chalk hatching that fills everything under the points down to `floor`. */
export function chalkShade(points: readonly Pt[], floor: number): string {
  if (points.length < 2) return ''
  const shape: Pt[] = [[points[0][0], floor], ...points, [points[points.length - 1][0], floor]]
  const fill = gen.polygon(shape, { ...shade, stroke: 'none', hachureGap: 11, hachureAngle: -58 })
  return gen.toPaths(fill).find((p) => p.stroke === CHALK)?.d ?? ''
}

/** A loop thrown around something, the way a teacher circles the answer. */
export function chalkLoop(width: number, height: number): string {
  return gen.toPaths(gen.ellipse(width / 2, height / 2, width * 0.96, height * 0.9, { ...BASE, roughness: 2.2, seed: 3 }))[0].d
}
