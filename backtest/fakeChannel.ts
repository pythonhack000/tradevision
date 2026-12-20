// Made-up channel calls on real candles, for testing the signal check and for the sample on the site.
import { candleLoader } from '../signals/candles'
import type { Call } from '../signals/channel'
import { BAR_S } from '../signals/check'
import { ENTRY_WAIT_S, HOLD_S, gradeSignal } from '../signals/grade'
import type { Side } from '../signals/parse'

const COINS = ['BTC', 'ETH', 'SOL'] as const
export const load = candleLoader()

/** Small seeded generator (mulberry32), so every run makes the same channels. */
export function seeded(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export type Kind = {
  name: string
  target: [number, number]
  stop: [number, number]
  /** Share of calls whose side is chosen by looking at the future. */
  foresight: number
  /** Share of losing posts the channel deletes. */
  deletes: number
}

const round = (price: number) => Number(price.toPrecision(5))

export async function makeCall(id: number, at: number, kind: Kind, random: () => number): Promise<Call> {
  const coin = COINS[Math.floor(random() * COINS.length)]
  const between = ([low, high]: [number, number]) => low + random() * (high - low)
  const [toTarget, toStop, isLong, isForeseen] = [between(kind.target), between(kind.stop), random() < 0.5, random() < kind.foresight]
  const from = Math.ceil(at / BAR_S) * BAR_S
  const after = await load(coin, '15m', from, from + ENTRY_WAIT_S + HOLD_S)
  const price = after[0].open
  const build = (side: Side): Call => {
    const up = side === 'long' ? 1 : -1
    return { id, at, editedAt: null, text: '', coin, side, entry: null, targets: [round(price * (1 + up * toTarget))], stop: round(price * (1 - up * toStop)), leverage: null }
  }
  const call = build(isLong ? 'long' : 'short')
  if (!isForeseen || gradeSignal(call, after, at).status === 'win') return call
  return build(isLong ? 'short' : 'long')
}
