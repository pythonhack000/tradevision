import type { CandleData } from '../types'
import { atr } from './noise'

/**
 * Chart figures measured from the candles themselves. Free models cannot read coordinates off a
 * chart, so Lilith names a figure and this file finds where it really is.
 */
export type ChartPoint = { time: number; price: number }
export type Swing = ChartPoint & { index: number; kind: 'high' | 'low' }
export type FigureKind = 'triangle' | 'rising wedge' | 'falling wedge' | 'rising channel' | 'falling channel' | 'range' | 'broadening'
export type Figure = { kind: FigureKind; upper: [ChartPoint, ChartPoint]; lower: [ChartPoint, ChartPoint] }

const LOOKBACK = 110
const SWING_SPAN = 3
/** A swing smaller than this many ATRs is noise inside a bigger one. */
const MIN_SWING_ATR = 1.2
const MIN_CANDLES = 30
/** Two touches closer than this do not make a line. */
const MIN_LINE_BARS = 8
/** How far both lines of a figure run past the last candle. */
const FIGURE_AHEAD_BARS = 8
const MAX_STRUCTURE_POINTS = 6
/** End width over start width: below this the lines converge, above the other they spread. */
const CONVERGES = 0.72
const SPREADS = 1.4
/** Slope per bar in ATRs under which a line counts as flat. */
const FLAT_SLOPE = 0.03

const barSeconds = (candles: readonly CandleData[]) => (candles[candles.length - 1].time - candles[0].time) / Math.max(1, candles.length - 1)

/** Turning points of the recent chart, high and low in turn, oldest first. Indexes are into `candles`. */
export function swings(candles: readonly CandleData[]): Swing[] {
  if (candles.length < MIN_CANDLES) return []
  const range = atr(candles.slice(-LOOKBACK))
  const from = Math.max(0, candles.length - LOOKBACK)
  const raw: Swing[] = []
  for (let i = from + SWING_SPAN; i < candles.length - 1; i += 1) {
    const c = candles[i]
    const around = candles.slice(i - SWING_SPAN, Math.min(candles.length, i + SWING_SPAN + 1))
    if (around.every((x) => x.high <= c.high)) raw.push({ index: i, time: c.time, price: c.high, kind: 'high' })
    if (around.every((x) => x.low >= c.low)) raw.push({ index: i, time: c.time, price: c.low, kind: 'low' })
  }
  return raw.reduce<Swing[]>((out, s) => {
    const last = out[out.length - 1]
    if (!last) return [s]
    if (last.kind === s.kind) {
      const isFurther = s.kind === 'high' ? s.price >= last.price : s.price <= last.price
      return isFurther ? [...out.slice(0, -1), s] : out
    }
    return Math.abs(s.price - last.price) >= range * MIN_SWING_ATR ? [...out, s] : out
  }, [])
}

/** Every local high (or low) of the recent chart: candidates for the touches of a line. */
function extremes(candles: readonly CandleData[], kind: 'high' | 'low'): Swing[] {
  const from = Math.max(0, candles.length - LOOKBACK)
  const out: Swing[] = []
  for (let i = from + SWING_SPAN; i < candles.length - 1; i += 1) {
    const around = candles.slice(i - SWING_SPAN, Math.min(candles.length, i + SWING_SPAN + 1))
    const c = candles[i]
    const isTurn = kind === 'high' ? around.every((x) => x.high <= c.high) : around.every((x) => x.low >= c.low)
    if (isTurn) out.push({ index: i, time: c.time, price: kind === 'high' ? c.high : c.low, kind })
  }
  return out
}

const at = (a: Swing, b: Swing, index: number) => a.price + ((b.price - a.price) / (b.index - a.index)) * (index - a.index)

/** The pair of turns whose line the candles respect best: touched often, rarely closed through, recent. */
function bestLine(candles: readonly CandleData[], kind: 'high' | 'low', range: number): [Swing, Swing] | null {
  const turns = extremes(candles, kind)
  const last = candles.length - 1
  let best: { line: [Swing, Swing]; score: number } | null = null
  for (let i = 0; i < turns.length; i += 1) {
    for (let j = i + 1; j < turns.length; j += 1) {
      const [a, b] = [turns[i], turns[j]]
      if (b.index - a.index < MIN_LINE_BARS) continue
      let broken = 0
      for (let k = a.index; k <= last; k += 1) {
        const over = (candles[k].close - at(a, b, k)) * (kind === 'high' ? 1 : -1)
        if (over > range * 0.4) broken += 1
      }
      const now = (at(a, b, last) - candles[last].close) * (kind === 'high' ? 1 : -1)
      // A line the price has already left far behind explains nothing about today.
      if (now < -range * 0.5 || now > range * 8) continue
      const touches = turns.filter((t) => t.index >= a.index && Math.abs(t.price - at(a, b, t.index)) <= range * 0.4).length
      const score = touches * 6 + (b.index - a.index) * 0.15 - broken * 4 - (last - b.index) * 0.12
      if (!best || score > best.score) best = { line: [a, b], score }
    }
  }
  return best?.line ?? null
}

const clean = (a: Swing, b: Swing, index: number, step: number): [ChartPoint, ChartPoint] => [
  { time: a.time, price: a.price },
  { time: b.time + (index - b.index) * step, price: at(a, b, index) },
]

/** The triangle, wedge, channel or range the price is in now, or null when there is none to draw. */
export function findFigure(candles: readonly CandleData[]): Figure | null {
  if (candles.length < MIN_CANDLES) return null
  const range = atr(candles.slice(-LOOKBACK))
  if (!(range > 0)) return null
  const top = bestLine(candles, 'high', range)
  const bottom = bestLine(candles, 'low', range)
  if (!top || !bottom) return null
  const last = candles.length - 1
  const begin = Math.max(top[0].index, bottom[0].index)
  const width = (i: number) => at(top[0], top[1], i) - at(bottom[0], bottom[1], i)
  if (width(begin) <= 0 || width(last) <= range * 0.3) return null
  // Converging lines stop at their meeting point instead of crossing.
  const shrink = (width(begin) - width(last)) / Math.max(1, last - begin)
  const meet = shrink > 0 ? last + width(last) / shrink : Infinity
  const end = Math.min(last + FIGURE_AHEAD_BARS, Math.floor(meet))
  const ratio = width(last) / width(begin)
  const slopes = [top, bottom].map(([a, b]) => (b.price - a.price) / (b.index - a.index) / range)
  const isUp = slopes.every((s) => s > FLAT_SLOPE)
  const isDown = slopes.every((s) => s < -FLAT_SLOPE)
  const kind: FigureKind = ratio < CONVERGES
    ? (isUp ? 'rising wedge' : isDown ? 'falling wedge' : 'triangle')
    : ratio > SPREADS ? 'broadening'
    : isUp ? 'rising channel' : isDown ? 'falling channel' : 'range'
  const step = barSeconds(candles)
  return { kind, upper: clean(top[0], top[1], end, step), lower: clean(bottom[0], bottom[1], end, step) }
}

/** The one line that holds the trend: under the lows when it rises, over the highs when it falls. */
export function findTrendline(candles: readonly CandleData[], isUp: boolean): [ChartPoint, ChartPoint] | null {
  if (candles.length < MIN_CANDLES) return null
  const line = bestLine(candles, isUp ? 'low' : 'high', atr(candles.slice(-LOOKBACK)))
  return line && clean(line[0], line[1], candles.length - 1 + FIGURE_AHEAD_BARS, barSeconds(candles))
}

/** The big move of the recent chart, from where it began to where it ended, for Fibonacci levels. */
export function findLeg(candles: readonly CandleData[]): [ChartPoint, ChartPoint] | null {
  if (candles.length < MIN_CANDLES) return null
  const recent = candles.slice(-LOOKBACK)
  const high = recent.reduce((m, c) => (c.high > m.high ? c : m))
  const low = recent.reduce((m, c) => (c.low < m.low ? c : m))
  const top = { time: high.time, price: high.high }
  const bottom = { time: low.time, price: low.low }
  return top.time < bottom.time ? [top, bottom] : [bottom, top]
}

/** The last swings with their names: HH and HL in a rise, LH and LL in a fall. */
export function findStructure(candles: readonly CandleData[]): { points: ChartPoint[]; names: string[] } | null {
  const all = swings(candles)
  const shown = all.slice(-MAX_STRUCTURE_POINTS)
  if (shown.length < 3) return null
  const names = shown.map((s) => {
    const before = all.slice(0, all.indexOf(s)).reverse().find((x) => x.kind === s.kind)
    if (!before) return ''
    return s.kind === 'high' ? (s.price > before.price ? 'HH' : 'LH') : (s.price > before.price ? 'HL' : 'LL')
  })
  return { points: shown.map(({ time, price }) => ({ time, price })), names }
}

/** The candle that moved the most lately: the one worth pointing at. Returns bars before the last one, 0 or less. */
export function loudestBar(candles: readonly CandleData[], within = 40): number {
  const recent = candles.slice(-within)
  const index = recent.reduce((best, c, i) => (Math.abs(c.close - c.open) > Math.abs(recent[best].close - recent[best].open) ? i : best), 0)
  return index - (recent.length - 1)
}

export type TradePlan = { side: 'long' | 'short'; entry: number; stopLoss: number; takeProfit: number }

/** A trade with a stop behind the nearest level and a target worth at least two risks. */
export function planTrade(candles: readonly CandleData[], side: 'long' | 'short', levels: readonly number[]): TradePlan | null {
  if (candles.length < MIN_CANDLES) return null
  const range = atr(candles.slice(-LOOKBACK))
  if (!(range > 0)) return null
  const entry = candles[candles.length - 1].close
  const sign = side === 'long' ? 1 : -1
  const behind = levels.filter((l) => (entry - l) * sign > 0).map((l) => Math.abs(entry - l)).sort((a, b) => a - b)[0] ?? range * 1.5
  const risk = Math.min(range * 3, Math.max(range, behind + range * 0.3))
  const ahead = levels.filter((l) => (l - entry) * sign >= risk * 1.5).map((l) => Math.abs(l - entry)).sort((a, b) => a - b)[0] ?? risk * 2
  const stopLoss = entry - sign * risk
  return stopLoss > 0 ? { side, entry, stopLoss, takeProfit: entry + sign * Math.min(ahead, risk * 4) } : null
}

const NOTE_REACH_BARS = 7
const NOTE_DISTANCES = [2.4, 3.4, 4.6, 6]

/**
 * Where a handwritten note about a candle fits: the nearest spot over or under it with no candles
 * in the way. Returns the tip of its arrow and the place of the words.
 */
export function placeNote(candles: readonly CandleData[], barsAgo: number): { tip: ChartPoint; text: ChartPoint } {
  const index = Math.max(0, Math.min(candles.length - 1, candles.length - 1 + barsAgo))
  const c = candles[index]
  const range = atr(candles.slice(-LOOKBACK)) || c.high - c.low || c.close * 0.01
  const step = barSeconds(candles)
  const around = candles.slice(Math.max(0, index - NOTE_REACH_BARS), index + NOTE_REACH_BARS + 4)
  const spots = NOTE_DISTANCES.flatMap((d) => [
    { tip: c.high + range * 0.25, price: c.high + range * d },
    { tip: c.low - range * 0.25, price: c.low - range * d },
  ])
  const crowd = (price: number) => around.filter((x) => x.high > price - range && x.low < price + range).length
  const best = spots.reduce((m, s) => (crowd(s.price) < crowd(m.price) ? s : m))
  return { tip: { time: c.time, price: best.tip }, text: { time: c.time + step * 2, price: best.price } }
}
