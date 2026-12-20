// The whole check: load candles, grade every call, build its control group and add it all up.
import type { CandleData } from '../types'
import type { Call, Channel } from './channel'
import { breakEvenRate, chanceOfAtLeast, controlRate, type Control } from './luck'
import { COST_PER_SIDE, ENTRY_WAIT_S, HOLD_S, gradeSignal, netReturn, realStop, settle, type Outcome } from './grade'

export const BAR_S = 900
const DAY_S = 86_400
const WEEK_S = 7 * DAY_S
/** Control trades come from this long before the week of the post, never from after it. */
const CONTROL_S = 28 * DAY_S
const HOLD_BARS = HOLD_S / BAR_S
/** A control trade every two hours. */
const CONTROL_STEP = 8
/** Stake used for the money line, in dollars. */
export const STAKE = 100
/** Below this many finished calls luck explains almost any record. */
export const MIN_CALLS = 20
/** A record rarer than this by luck alone counts as better than luck. */
export const RARE = 0.05
/** Calls are graded this many at a time. */
const PARALLEL = 4

export type LoadCandles = (coin: string, interval: '15m' | '1m', from: number, to: number) => Promise<CandleData[]>

export type GradedCall = Call & {
  outcome: Outcome
  control: Control | null
  breakEven: number | null
  /** Net result of STAKE dollars at the leverage the channel named, or at 1x. */
  pnl: number | null
}
/** A call that could not be graded, and why. */
export type SkippedCall = Call & { skipped: 'no-date' | 'no-market' | 'no-data' }

export type Report = {
  graded: GradedCall[]
  skipped: SkippedCall[]
  wins: number
  finished: number
  rate: number | null
  /** Average win rate of the same trades opened at ordinary moments. */
  controlRate: number | null
  breakEven: number | null
  /** Chance that the same trades at ordinary moments win at least this often. */
  luck: number | null
  pnl: number
  /** Win rate if every missing post was a losing call. */
  worstRate: number | null
  editedAfterExit: number
  noStop: number
  liquidatedFirst: number
  verdict: 'too-few' | 'luck' | 'losing' | 'hidden' | 'better'
}

/** Thrown by a loader when the exchange does not list the coin. */
export class UnknownCoinError extends Error {}

const exitsOf = (o: Outcome) => o.status === 'win' || o.status === 'loss' || o.status === 'timeout'

/** Looks inside the 15-minute candle that held both ends, minute by minute. */
async function resolveUnclear(call: Call, outcome: Outcome, load: LoadCandles): Promise<Outcome> {
  if (outcome.status !== 'unclear' || outcome.exitAt === null || outcome.entry === null) return outcome
  const minutes = await load(call.coin, '1m', outcome.exitAt, outcome.exitAt + BAR_S - 60)
  const protection = realStop(call, outcome.entry)
  const done = settle(minutes, 0, minutes.length, { side: call.side, entry: outcome.entry, target: call.targets[0], stop: protection.price })
  if (!done || done.result === 'both') return outcome
  const isWin = done.result === 'win'
  return { ...outcome, status: done.result, isLiquidated: !isWin && protection.isLiquidation, exit: isWin ? call.targets[0] : protection.price }
}

export function shapeOf(call: Pick<Call, 'side' | 'targets' | 'stop' | 'leverage'>, entry: number) {
  const { price } = realStop(call, entry)
  return { side: call.side, toTarget: Math.abs(call.targets[0] / entry - 1), toStop: price === null ? null : Math.abs(price / entry - 1) }
}

/** Win rate of the same trade over the four weeks before `at`. */
export async function controlFor(call: Pick<Call, 'coin' | 'side' | 'targets' | 'stop' | 'leverage'>, entry: number, at: number, load: LoadCandles): Promise<Control | null> {
  const end = Math.floor(at / WEEK_S) * WEEK_S
  const before = await load(call.coin, '15m', end - CONTROL_S, end - BAR_S)
  return controlRate(before, shapeOf(call, entry), HOLD_BARS, CONTROL_STEP)
}

async function gradeCall(call: Call, load: LoadCandles): Promise<GradedCall | SkippedCall> {
  if (call.at === null) return { ...call, skipped: 'no-date' }
  try {
    const from = Math.ceil(call.at / BAR_S) * BAR_S
    const after = await load(call.coin, '15m', from, from + ENTRY_WAIT_S + HOLD_S)
    if (!after.length) return { ...call, skipped: 'no-data' }
    const outcome = await resolveUnclear(call, gradeSignal(call, after, call.at), load)
    if (outcome.entry === null) return { ...call, outcome, control: null, breakEven: null, pnl: null }
    const shape = shapeOf(call, outcome.entry)
    return {
      ...call, outcome,
      control: exitsOf(outcome) ? await controlFor(call, outcome.entry, call.at, load) : null,
      breakEven: shape.toStop === null ? null : breakEvenRate(shape.toTarget, shape.toStop, COST_PER_SIDE),
      pnl: exitsOf(outcome) && outcome.exit !== null ? STAKE * netReturn(call.side, outcome.entry, outcome.exit, call.leverage ?? 1) : null,
    }
  } catch (error) {
    if (error instanceof UnknownCoinError) return { ...call, skipped: 'no-market' }
    throw error
  }
}

const mean = (values: readonly number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null)

export function summarize(channel: Pick<Channel, 'missing'>, results: readonly (GradedCall | SkippedCall)[]): Report {
  const graded = results.filter((r): r is GradedCall => 'outcome' in r)
  const finished = graded.filter((g) => exitsOf(g.outcome))
  const wins = finished.filter((g) => g.outcome.status === 'win').length
  const rate = finished.length ? wins / finished.length : null
  const controlled = finished.filter((g) => g.control !== null)
  const rates = controlled.map((g) => g.control?.rate ?? 0)
  const controlledWins = controlled.filter((g) => g.outcome.status === 'win').length
  const luck = controlled.length ? chanceOfAtLeast(controlledWins, rates) : null
  // Suppose every missing post was a losing call of the channel's ordinary kind.
  const missing = channel.missing ?? 0
  const average = mean(rates)
  const worstRate = missing && finished.length ? wins / (finished.length + missing) : null
  const worstLuck = missing && average !== null ? chanceOfAtLeast(controlledWins, [...rates, ...Array<number>(missing).fill(average)]) : luck
  const pnl = finished.reduce((sum, g) => sum + (g.pnl ?? 0), 0)
  const verdict = finished.length < MIN_CALLS || luck === null || worstLuck === null ? 'too-few'
    : luck >= RARE ? (pnl < 0 ? 'losing' : 'luck')
      : worstLuck >= RARE ? 'hidden' : 'better'
  return {
    graded, skipped: results.filter((r): r is SkippedCall => 'skipped' in r),
    wins, finished: finished.length, rate, controlRate: average,
    breakEven: mean(finished.flatMap((g) => g.breakEven ?? [])),
    luck, pnl, worstRate, verdict,
    editedAfterExit: graded.filter((g) => g.editedAt !== null && g.outcome.exitAt !== null && g.editedAt > g.outcome.exitAt).length,
    noStop: graded.filter((g) => g.stop === null).length,
    liquidatedFirst: graded.filter((g) => g.stop !== null && g.outcome.entry !== null && realStop(g, g.outcome.entry).isLiquidation).length,
  }
}

/** Grades every call of a channel; `onProgress` gets how many are done. */
export async function checkChannel(channel: Channel, load: LoadCandles, onProgress: (done: number) => void = () => {}): Promise<Report> {
  const results: (GradedCall | SkippedCall)[] = []
  for (let i = 0; i < channel.calls.length; i += PARALLEL) {
    results.push(...await Promise.all(channel.calls.slice(i, i + PARALLEL).map((call) => gradeCall(call, load))))
    onProgress(results.length)
  }
  return summarize(channel, results)
}

export type Preview = { entry: number; target: number; stop: number | null; isLiquidation: boolean; breakEven: number | null; control: Control | null; toTarget: number; toStop: number | null }

/** One call that has not played out yet: what it needs, and what the same trade did over the last weeks. */
export async function previewCall(call: Call, now: number, load: LoadCandles): Promise<Preview> {
  const recent = await load(call.coin, '15m', now - DAY_S, now)
  const price = recent[recent.length - 1]?.close
  if (!price) throw new Error(`No price for ${call.coin}`)
  const entry = call.entry ? Math.min(call.entry.high, Math.max(call.entry.low, price)) : price
  const protection = realStop(call, entry)
  const shape = shapeOf(call, entry)
  return {
    entry, target: call.targets[0], stop: protection.price, isLiquidation: protection.isLiquidation, ...shape,
    breakEven: shape.toStop === null ? null : breakEvenRate(shape.toTarget, shape.toStop, COST_PER_SIDE),
    control: await controlFor(call, entry, now, load),
  }
}
