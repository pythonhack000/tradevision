import { describe, expect, it } from 'vitest'
import type { CandleData } from '../types'
import type { Call } from './channel'
import { BAR_S, checkChannel, summarize, UnknownCoinError, type GradedCall, type LoadCandles } from './check'
import { breakEvenRate, chanceOfAtLeast, controlRate } from './luck'

const call = (extra: Partial<Call> = {}): Call => ({ id: 1, at: 40 * 86_400, editedAt: null, text: '', coin: 'BTC', side: 'long', entry: null, targets: [101], stop: 99, leverage: null, ...extra })
/** Price swings 2% around 100 every candle, so one 15-minute candle always holds both ends. */
const wild: LoadCandles = async (_coin, interval, from, to) => {
  const step = interval === '1m' ? 60 : BAR_S
  const out: CandleData[] = []
  for (let t = from; t <= to; t += step) out.push({ time: t, open: 100, high: interval === '1m' ? 101.5 : 102, low: interval === '1m' ? 99.5 : 98, close: 100 })
  return out
}
const channel = (calls: Call[], missing: number | null = 0) => ({ name: null, posts: calls.length, calls, claimed: null, missing, ids: new Set<number>() })

describe('luck', () => {
  it('matches the binomial for equal chances', () => {
    expect(chanceOfAtLeast(2, [0.5, 0.5, 0.5])).toBeCloseTo(0.5)
    expect(chanceOfAtLeast(0, [0.2, 0.9])).toBeCloseTo(1)
  })
  it('asks nine wins in ten of a stop nine times wider than the target', () => {
    expect(breakEvenRate(0.01, 0.09, 0)).toBeCloseTo(0.9)
  })
  it('gives no control rate on too little history', () => {
    expect(controlRate([], { side: 'long', toTarget: 0.01, toStop: 0.01 }, 10, 1)).toBeNull()
  })
})

describe('checkChannel', () => {
  it('opens the minute candles when a 15-minute one holds both ends', async () => {
    const report = await checkChannel(channel([call()]), wild)
    expect(report.graded[0].outcome).toMatchObject({ status: 'win', exit: 101 })
  })

  it('never reads a candle from after the post for the control group', async () => {
    const asked: [number, number][] = []
    await checkChannel(channel([call()]), async (coin, interval, from, to) => { asked.push([from, to]); return wild(coin, interval, from, to) })
    const control = asked.filter(([from]) => from < 40 * 86_400)
    expect(control.length).toBeGreaterThan(0)
    expect(control.every(([, to]) => to < 40 * 86_400)).toBe(true)
  })

  it('names the reason a call was skipped and goes on', async () => {
    const load: LoadCandles = async (coin, ...rest) => { if (coin === 'NOPE') throw new UnknownCoinError(coin); return wild(coin, ...rest) }
    const report = await checkChannel(channel([call({ at: null }), call({ coin: 'NOPE' }), call()]), load)
    expect(report.skipped.map((s) => s.skipped)).toEqual(['no-date', 'no-market'])
    expect(report.finished).toBe(1)
  })

  it('does not hide a failed download behind a report', async () => {
    await expect(checkChannel(channel([call()]), async () => { throw new Error('HTTP 500') })).rejects.toThrow('HTTP 500')
  })
})

describe('summarize', () => {
  const graded = (isWin: boolean, control = 0.5): GradedCall => ({
    ...call(), control: { rate: control, trades: 100 }, breakEven: 0.5, pnl: isWin ? 1 : -1,
    outcome: { status: isWin ? 'win' : 'loss', isLiquidated: false, entryAt: 0, entry: 100, exitAt: 1, exit: isWin ? 101 : 99 },
  })
  const record = (wins: number, losses: number, control?: number) => [...Array(wins).fill(0).map(() => graded(true, control)), ...Array(losses).fill(0).map(() => graded(false, control))]

  it('refuses to judge a short record', () => {
    expect(summarize({ missing: 0 }, record(10, 0)).verdict).toBe('too-few')
  })
  it('is not impressed by 90% when the same trades win 90% at any moment', () => {
    expect(summarize({ missing: 0 }, record(36, 4, 0.9)).verdict).toBe('luck')
  })
  it('admits a record that luck does not explain', () => {
    expect(summarize({ missing: 0 }, record(32, 8)).verdict).toBe('better')
  })
  it('takes the praise back when the missing posts could explain the record', () => {
    expect(summarize({ missing: 20 }, record(32, 8))).toMatchObject({ verdict: 'hidden', worstRate: 32 / 60 })
  })
})
