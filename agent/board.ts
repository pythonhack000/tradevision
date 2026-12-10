import type { CandleData } from '../types'
import { BOARD_WORDS, type BoardWord } from '../locales/boardWords'
import { LANG, VOICE } from '../utils/i18n'
import { parseCommands, type AgentCommand } from './commands'
import { firstPrice } from './localAgent'
import { findFigure, loudestBar, swings } from './figures'
import { atr } from './noise'
import { atMarketScale } from './priceScale'

/**
 * What Lilith may put on the chart. Free models invent prices, so the site finds the real levels
 * itself, shows them to the model, and snaps or drops whatever the model draws anyway.
 */
export type BoardLevel = { price: number; touches: number }

const LOOKBACK = 150
const PIVOT_SPAN = 2
const MIN_CANDLES = 30
/** Bars between two touches; closer ones are the same visit to the level. */
const TOUCH_GAP_BARS = 4
/** Distances below are in ATRs, so one set of rules fits every symbol and timeframe. */
const TOUCH_WITHIN = 0.3
const MERGE_WITHIN = 0.6
const SNAP_WITHIN = 1
const LEVEL_NEAREST = 0.8
const LEVEL_FARTHEST = 4.5
/** About how far price drifts over the 16 bars a path covers (square root of time). */
const PATH_REACH = 4
const MIN_ZONE_HEIGHT = 0.6
const MAX_ZONE_HEIGHT = 2
const LEVELS_PER_SIDE = 2
const MAX_LINES = 4
const MAX_PATH_POINTS = 3
const MIN_LEG = 0.15

/** Turning candles at the level, one per visit, oldest first. Passing through it does not count. */
export function touchesOf(candles: readonly CandleData[], price: number): CandleData[] {
  const recent = candles.slice(-LOOKBACK)
  const within = atr(recent) * TOUCH_WITHIN
  const out: { candle: CandleData; index: number }[] = []
  recent.forEach((candle, index) => {
    const around = recent.slice(Math.max(0, index - PIVOT_SPAN), index + PIVOT_SPAN + 1)
    const isTurn = (Math.abs(candle.high - price) <= within && around.every((x) => x.high <= candle.high))
      || (Math.abs(candle.low - price) <= within && around.every((x) => x.low >= candle.low))
    const previous = out[out.length - 1]
    if (isTurn && (!previous || index - previous.index >= TOUCH_GAP_BARS)) out.push({ candle, index })
  })
  return out.map((t) => t.candle)
}

function pivots(candles: readonly CandleData[]): number[] {
  const out: number[] = []
  candles.forEach((c, i) => {
    const around = candles.slice(Math.max(0, i - PIVOT_SPAN), i + PIVOT_SPAN + 1)
    if (around.length <= PIVOT_SPAN) return
    if (around.every((x) => x.high <= c.high)) out.push(c.high)
    if (around.every((x) => x.low >= c.low)) out.push(c.low)
  })
  return out
}

function mergeClose(prices: readonly number[], gap: number): number[] {
  const groups: number[][] = []
  for (const price of [...prices].sort((a, b) => a - b)) {
    const last = groups[groups.length - 1]
    if (last && price - last[0] <= gap) last.push(price)
    else groups.push([price])
  }
  return groups.map((g) => g.reduce((s, p) => s + p, 0) / g.length)
}

/** The nearest level on a side, then the most touched one a full ATR further. */
function pickSide(levels: readonly BoardLevel[], price: number, range: number): BoardLevel[] {
  const byDistance = [...levels].sort((a, b) => Math.abs(a.price - price) - Math.abs(b.price - price))
  const [nearest, ...rest] = byDistance
  if (!nearest) return []
  const second = rest.filter((l) => Math.abs(l.price - nearest.price) >= range).sort((a, b) => b.touches - a.touches)
  return [nearest, ...second].slice(0, LEVELS_PER_SIDE)
}

/** Real swing levels around the price: up to two above and two below, sorted by price. */
export function boardLevels(candles: readonly CandleData[]): BoardLevel[] {
  if (candles.length < MIN_CANDLES) return []
  const recent = candles.slice(-LOOKBACK)
  const range = atr(recent)
  const price = recent[recent.length - 1].close
  if (!(range > 0)) return []
  const levels = mergeClose(pivots(recent), range * MERGE_WITHIN)
    .filter((p) => Math.abs(p - price) >= range * LEVEL_NEAREST && Math.abs(p - price) <= range * LEVEL_FARTHEST)
    .map((p) => ({ price: p, touches: Math.max(1, touchesOf(recent, p).length) }))
  return [
    ...pickSide(levels.filter((l) => l.price < price), price, range),
    ...pickSide(levels.filter((l) => l.price > price), price, range),
  ].sort((a, b) => a.price - b.price)
}

/** Whole numbers for big prices, cents for middling ones: the way a person would say it. */
export const priceTag = (n: number) => (n >= 1000 ? String(Math.round(n)) : n >= 1 ? n.toFixed(2) : String(Number(n.toPrecision(5))))

export type TrendDirection = 'bullish' | 'bearish' | 'ranging'
export type Scenario = { path: number[]; breaksAbove: boolean; breaksAt: number }

/** A level that is missing on one side is replaced by a move of this many ATRs. */
const OPEN_SIDE = 2

/**
 * The forecast the model is asked to retell: with the trend, after a pullback half way to the
 * opposite level. Computed here because free models describe one direction and draw the other.
 */
export function boardScenario(candles: readonly CandleData[], trend: TrendDirection): Scenario | null {
  const levels = boardLevels(candles)
  if (!levels.length) return null
  const price = candles[candles.length - 1].close
  const range = atr(candles.slice(-LOOKBACK))
  const above = levels.find((l) => l.price > price)?.price ?? price + range * OPEN_SIDE
  const below = [...levels].reverse().find((l) => l.price < price)?.price ?? price - range * OPEN_SIDE
  // Without a trend the range breaks toward neither side, so the nearer wall is tested first.
  const isUp = trend === 'bullish' || (trend === 'ranging' && above - price <= price - below)
  const pullback = trend === 'ranging' ? [] : [isUp ? price - (price - below) / 2 : price + (above - price) / 2]
  return { path: [price, ...pullback, isUp ? above : below], breaksAbove: !isUp, breaksAt: isUp ? below : above }
}

function describe(s: Scenario): string {
  const steps = s.path.slice(1).map((p, i) => `${p > s.path[i] ? 'РАСТЁТ до' : 'ПАДАЕТ до'} ${priceTag(p)}`)
  return `цена сейчас ${priceTag(s.path[0])}, сначала ${steps.join(', потом ')}. Ломает сценарий закрепление ${s.breaksAbove ? 'выше' : 'ниже'} ${priceTag(s.breaksAt)}`
}

const FIGURE_RU: Record<string, string> = {
  triangle: 'треугольник', 'rising wedge': 'восходящий клин', 'falling wedge': 'нисходящий клин', 'rising channel': 'канал вверх',
  'falling channel': 'канал вниз', range: 'боковик', broadening: 'расширяющаяся фигура',
}
const SWINGS_SHOWN = 8

/** What the chart really shows, as prompt text: the model draws from these points instead of guessing. */
export function boardContext(candles: readonly CandleData[], trend: TrendDirection): string {
  const levels = boardLevels(candles)
  const scenario = boardScenario(candles, trend)
  if (!scenario) return ''
  const price = candles[candles.length - 1].close
  return [
    'НАСТОЯЩИЕ УРОВНИ (цены бери отсюда, не выдумывай):',
    ...levels.map((l) => `- ${priceTag(l.price)} ${l.price > price ? 'сопротивление' : 'поддержка'}, касаний: ${l.touches}`),
    `РАЗВОРОТЫ (баров назад, цена): ${swings(candles).slice(-SWINGS_SHOWN).map((s) => `${s.index - (candles.length - 1)} ${s.kind === 'high' ? 'хай' : 'лоу'} ${priceTag(s.price)}`).join('; ')}`,
    `САМАЯ ГРОМКАЯ СВЕЧА: ${loudestBar(candles)}`,
    `ФИГУРА СЕЙЧАС: ${FIGURE_RU[findFigure(candles)?.kind ?? ''] ?? 'нет чёткой'}`,
    `СЦЕНАРИЙ: ${describe(scenario)}.`,
    `Для разбора, прогноза и урока перескажи сценарий своими словами, направление не меняй, и вставь тег: [DRAW:PATH:${scenario.path.map(priceTag).join(':')}:твоя подпись 2–4 слова].`,
  ].join('\n')
}

function nearestLevel(levels: readonly BoardLevel[], price: number, within: number): BoardLevel | null {
  return levels.reduce<BoardLevel | null>((best, l) => {
    const distance = Math.abs(l.price - price)
    return distance <= within && (!best || distance < Math.abs(best.price - price)) ? l : best
  }, null)
}

type Board = { levels: readonly BoardLevel[]; range: number; price: number; candles: readonly CandleData[]; question: string }

function tidyPath(prices: readonly number[], b: Board): number[] {
  const reach = b.range * PATH_REACH
  const lowest = Math.min(b.price, ...b.levels.map((l) => l.price))
  const highest = Math.max(b.price, ...b.levels.map((l) => l.price))
  const points = prices.slice(1).map((p) => {
    // Past the last real level there is nothing to aim at, so the path stops there.
    const floor = lowest < b.price ? Math.max(lowest, b.price - reach * 1.5) : b.price - reach / 2
    const roof = highest > b.price ? Math.min(highest, b.price + reach * 1.5) : b.price + reach / 2
    return Math.min(roof, Math.max(floor, p))
  })
  // Two stops closer than a sliver of a candle are one stop; a path that returns to now says nothing.
  return points.reduce<number[]>((out, p) => (Math.abs(p - out[out.length - 1]) < b.range * MIN_LEG ? out : [...out, p]), [b.price]).slice(0, MAX_PATH_POINTS)
}

/** The same place always gets the same words, so a redraw does not reshuffle the board. */
function word(kind: BoardWord, price: number): string {
  const options = BOARD_WORDS[LANG][VOICE][kind]
  return options[Math.round(Math.abs(price) * 100) % options.length]
}

const NOTE_LIMIT = 48
const MIN_NOTE_WORDS = 3
const ALIEN: Record<typeof LANG, RegExp> = { ru: /[a-z]{4,}/i, en: /[а-яё]/i }
/** Swearing is her job, slurs are not. */
const SLUR = /пид[оа]р|педик|чурк|хач|жид|нигер|fag|nigg|retard/i

/** A note in her own words, when it reads as a sentence: free models write nonsense in two-word labels. */
function ownNote(label: string): string | null {
  const said = label.trim()
  return said.split(/\s+/).length >= MIN_NOTE_WORDS && said.length <= NOTE_LIMIT && !ALIEN[LANG].test(said) && !SLUR.test(said) ? said : null
}

function pathTag(points: readonly number[]): string {
  const end = points[points.length - 1]
  return `[DRAW:PATH:${points.map(priceTag).join(':')}:${word(end > points[0] ? 'up' : 'down', end)}]`
}

/** A free-hand point pulled onto the candle it was aimed at; null when it is off the chart. */
function tidyPoint(p: { bars: number; price: number }, b: Board): string | null {
  const recent = b.candles.slice(-LOOKBACK)
  const room = b.range * PATH_REACH
  if (p.price < Math.min(...recent.map((c) => c.low)) - room || p.price > Math.max(...recent.map((c) => c.high)) + room) return null
  const candle = p.bars <= 0 ? b.candles[b.candles.length - 1 + p.bars] : undefined
  const edge = candle && [candle.high, candle.low].find((x) => Math.abs(x - p.price) <= b.range)
  return `${p.bars}@${priceTag(edge ?? p.price)}`
}

/** One model drawing made honest, or null when it points at nothing real. */
function tidyCommand(command: AgentCommand, b: Board): string | null {
  const note = 'label' in command && command.label ? ownNote(command.label) : null
  const label = note ? `:${note}` : ''
  const wall = (p: number) => word(p > b.price ? 'resistance' : 'support', p)
  const snap = (p: number) => nearestLevel(b.levels, p, b.range * SNAP_WITHIN)
  switch (command.type) {
    case 'HORIZONTAL': {
      const level = snap(command.value)
      if (level) return `[DRAW:HORIZONTAL:${priceTag(level.price)}:${wall(level.price)}]`
      // A price the person named, or one the candles keep turning at, is a level too.
      const isNamed = b.question.replace(/[\s,]/g, '').includes(String(Math.round(command.value)))
      return isNamed || touchesOf(b.candles, command.value).length > 1 ? `[DRAW:HORIZONTAL:${priceTag(command.value)}:${wall(command.value)}]` : null
    }
    case 'ZONE': {
      const middle = (command.priceTop + command.priceBottom) / 2
      const level = snap(middle)
      if (!level) return null
      const height = command.priceTop - command.priceBottom
      // A zone thinner than a candle is a hairline on screen: draw the level it stands for.
      if (height < b.range * MIN_ZONE_HEIGHT) return `[DRAW:HORIZONTAL:${priceTag(level.price)}:${wall(level.price)}]`
      const half = Math.min(height, b.range * MAX_ZONE_HEIGHT) / 2
      return `[DRAW:ZONE:${priceTag(level.price - half)}:${priceTag(level.price + half)}:${command.zoneType}:${wall(level.price)}]`
    }
    case 'CIRCLE': {
      const extremes = b.candles.slice(-LOOKBACK).flatMap((c) => [c.high, c.low])
      const closest = extremes.reduce((best, p) => (Math.abs(p - command.price) < Math.abs(best - command.price) ? p : best))
      return Math.abs(closest - command.price) <= b.range * SNAP_WITHIN
        ? `[DRAW:CIRCLE:${priceTag(closest)}:${word(b.candles.slice(-LOOKBACK).some((c) => c.high === closest) ? 'top' : 'bottom', closest)}]` : null
    }
    case 'TRENDLINE': {
      const from = b.candles[Math.max(0, b.candles.length - 30)].close
      const isOnChart = Math.abs(command.endPrice - b.price) <= b.range * 2 && Math.abs(command.startPrice - from) <= b.range * 2
      return isOnChart ? `[DRAW:TRENDLINE:${priceTag(command.startPrice)}:${priceTag(command.endPrice)}${label}]` : null
    }
    case 'PATH': {
      const points = tidyPath(command.prices, b)
      return points.length > 1 ? pathTag(points) : null
    }
    case 'LINE': {
      const points = command.points.map((p) => tidyPoint(p, b))
      return points.every((p) => p !== null) ? `[DRAW:${command.hasArrow ? 'ARROW' : 'LINE'}:${points.join(':')}${label}]` : null
    }
    case 'TEXT': {
      const at = tidyPoint(command.at, b)
      return at && label && `[DRAW:TEXT:${at}${label}]`
    }
    case 'DOODLE': {
      const at = command.at && tidyPoint(command.at, b)
      return `[DRAW:DOODLE:${command.name}${at ? `:${at}` : ''}]`
    }
    case 'FIGURE':
      return `[DRAW:${command.figure}${label}]`
    case 'CALLOUT':
      return `[DRAW:NOTE:${command.bars}${label || `:${word('loud', command.bars)}`}]`
    case 'TRADE':
      return `[DRAW:TRADE:${command.side.toUpperCase()}]`
    default:
      return null
  }
}

const DRAW_TAG = /\[DRAW:[^\]\n]*\]/g
/** How many of each shape one reply may put on the board. */
const LIMIT: Partial<Record<AgentCommand['type'], number>> = { HORIZONTAL: MAX_LINES, ZONE: 2, CIRCLE: 2, FIGURE: 4, CALLOUT: 3, LINE: 3, TEXT: 2 }

/** A circle on top of a level says the same thing twice and their labels collide. */
function dropCrowdedCircle(text: string, b: Board): string {
  const lines = parseCommands(text).flatMap((c) => (c.command.type === 'HORIZONTAL' ? [c.command.value] : []))
  return text.replace(/\[DRAW:CIRCLE:([\d.]+)[^\]\n]*\]/g, (raw, price: string) => (lines.some((l) => Math.abs(l - Number(price)) < b.range / 2) ? '' : raw))
}

/** The model's reply with its drawings snapped to real levels and the invented ones removed. */
export function tidyBoard(text: string, candles: readonly CandleData[], trend: TrendDirection = 'ranging', question = ''): string {
  const levels = boardLevels(candles)
  if (!levels.length) return text
  const b: Board = { levels, range: atr(candles.slice(-LOOKBACK)), price: candles[candles.length - 1].close, candles, question }
  const used = new Set<string>()
  const counts = new Map<AgentCommand['type'], number>()
  const tidied = text.replace(DRAW_TAG, (raw) => {
    const parsed = parseCommands(raw)[0]?.command
    const clean = parsed && tidyCommand(atMarketScale(parsed, b.price), b)
    const drawn = clean ? parseCommands(clean)[0]?.command : undefined
    if (!clean || !drawn) return ''
    const place = drawn.type === 'HORIZONTAL' ? `H${drawn.value}` : clean
    const count = (counts.get(drawn.type) ?? 0) + 1
    if (used.has(place) || count > (LIMIT[drawn.type] ?? 1)) return ''
    used.add(place)
    counts.set(drawn.type, count)
    return clean
  })
  const total = [...counts.values()].reduce((sum, n) => sum + n, 0)
  if (!counts.has('PATH')) {
    // A breakdown that forgot its forecast gets the site's own; a single line was all that was asked for.
    const path = total >= 2 ? boardScenario(candles, trend)?.path : undefined
    return dropCrowdedCircle(path ? `${tidied}\n${pathTag(path)}` : tidied, b)
  }
  // A forecast always stands between the nearest wall above and the nearest floor below.
  const above = levels.find((l) => l.price > b.price)
  const below = [...levels].reverse().find((l) => l.price < b.price)
  const missing = [above, below]
    .filter((level): level is BoardLevel => level !== undefined && ![...used].some((u) => u.startsWith('H') && (Number(u.slice(1)) > b.price) === (level.price > b.price)))
    .map((level) => `[DRAW:HORIZONTAL:${priceTag(level.price)}:${word(level.price > b.price ? 'resistance' : 'support', level.price)}]`)
  const extra = [...missing, ...dressUp(counts, b)]
  return dropCrowdedCircle(extra.length ? `${tidied}\n${extra.join('\n')}` : tidied, b)
}

/** A figure whose sides are far from the price explains nothing about today. */
const FIGURE_NEAR_ATR = 4

function isFigureNear(b: Board): boolean {
  const f = findFigure(b.candles)
  const sides = f && [f.upper[1].price, f.lower[1].price]
  return Boolean(f && f.kind !== 'broadening' && sides?.every((p) => Math.abs(p - b.price) <= b.range * FIGURE_NEAR_ATR))
}

/** A breakdown gets the figure the price is in and an arrow to the candle that started it, unless she drew her own. */
function dressUp(counts: ReadonlyMap<AgentCommand['type'], number>, b: Board): string[] {
  const bars = loudestBar(b.candles)
  const loud = b.candles[b.candles.length - 1 + bars]
  const hasHand = counts.has('CALLOUT') || counts.has('CIRCLE') || counts.has('TEXT')
  return [
    ...(counts.has('FIGURE') || counts.has('LINE') || counts.has('TRENDLINE') ? [] : [isFigureNear(b) ? '[DRAW:FIGURE]' : '[DRAW:TREND]']),
    ...(hasHand ? [] : [`[DRAW:NOTE:${bars}:${word('loud', loud.close)}]`]),
  ]
}

const ASKS_FOR_ALERT = /алерт|оповест|уведом|сообщи|предупред|напомни|дай знать|alert|notify|remind|let me know|tell me when/i
const ALERT_TAG = /\[ALERT:(?:ABOVE|BELOW):[^\]\n]*\]/gi

export const asksForAlert = (question: string): boolean => ASKS_FOR_ALERT.test(question)

/** A price further from the market than this many times is a timeframe or a count, not an alert. */
const ALERT_RATIO = 3

/** Alerts ring on the person's phone: none unless asked for, and the one asked for is set even if the model forgot. */
export function settleAlerts(reply: string, question: string, market: number): string {
  if (!asksForAlert(question)) return reply.replace(ALERT_TAG, '')
  const price = firstPrice(question)
  const isMissing = !reply.match(ALERT_TAG) && !/сними|снять|убери|удали|remove|delete|cancel/i.test(question)
  if (!isMissing || price === null || price > market * ALERT_RATIO || price < market / ALERT_RATIO) return reply
  return `${reply}\n[ALERT:${price > market ? 'ABOVE' : 'BELOW'}:${price}]`
}
