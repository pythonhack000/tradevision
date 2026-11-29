// Open positions recorded from «Хочу войти»: they close themselves when price reaches the stop or
// the take, and remember whether Lilith had let the trade in.
import type { CandleData } from '../../types'

export type Gate = 'go' | 'no_go'
export type ExitReason = 'take' | 'stop' | 'manual'

export type Position = {
  id: string
  accountId: string
  symbol: string
  side: 'long' | 'short'
  entry: number
  stop: number
  /** 0 when there is no target: only the stop closes it automatically. */
  take: number
  /** Position size in units of the instrument (coins, contracts, base currency). */
  units: number
  gate: Gate
  openedAt: number
}

export function pnlAt(p: Pick<Position, 'side' | 'entry' | 'units'>, exit: number): number {
  return (p.side === 'long' ? exit - p.entry : p.entry - exit) * p.units
}

/**
 * The first candle after the open that touches the stop or the take decides the exit. When one candle
 * touches both, the stop wins: we cannot know the order inside it, so the result is the cautious one.
 */
export function checkExit(p: Position, candles: readonly CandleData[], barSeconds: number): { price: number; reason: ExitReason; at: number } | null {
  for (const c of candles) {
    if (c.time + barSeconds <= p.openedAt / 1000) continue
    const hitStop = p.side === 'long' ? c.low <= p.stop : c.high >= p.stop
    const hitTake = p.take > 0 && (p.side === 'long' ? c.high >= p.take : c.low <= p.take)
    if (hitStop) return { price: p.stop, reason: 'stop', at: c.time * 1000 }
    if (hitTake) return { price: p.take, reason: 'take', at: c.time * 1000 }
  }
  return null
}

export type ObedienceStats = { withLilith: { trades: number; pnl: number }; againstLilith: { trades: number; pnl: number } }

/** How trades went when the student followed Lilith's verdict and when they entered against it. */
export function obedience(trades: readonly { gate?: Gate; pnl: number }[]): ObedienceStats {
  const sum = (gate: Gate) => {
    const list = trades.filter((t) => t.gate === gate)
    return { trades: list.length, pnl: list.reduce((s, t) => s + t.pnl, 0) }
  }
  return { withLilith: sum('go'), againstLilith: sum('no_go') }
}
