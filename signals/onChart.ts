// Puts a graded call on the chart: the position box from the moment it opened, on a timeframe that reaches back to it.
import type { DrawingObject, Timeframe } from '../types'
import type { GradedCall } from './check'
import { realStop } from './grade'

export const SIGNAL_DRAWING_PREFIX = 'signal_'
const DAY_S = 86_400
/** The chart loads 1000 candles; each timeframe is used while the call still has room before it. */
const REACH: readonly [Timeframe, number][] = [['15m', 8 * DAY_S], ['1H', 35 * DAY_S], ['4H', 150 * DAY_S]]

export const signalTimeframe = (call: GradedCall, now: number): Timeframe =>
  REACH.find(([, reach]) => now - (call.outcome.entryAt ?? 0) < reach)?.[0] ?? '1D'

export function signalDrawing(call: GradedCall, from: number): DrawingObject | null {
  const { entry, exitAt } = call.outcome
  if (entry === null) return null
  const stop = realStop(call, entry).price ?? entry
  return {
    id: `${SIGNAL_DRAWING_PREFIX}${call.id ?? call.at}`, tool: call.side === 'long' ? 'longPosition' : 'shortPosition', positionSide: call.side,
    entryPrice: entry, stopLoss: stop, takeProfit: call.targets[0], locked: true,
    start: { time: from, price: entry }, end: { time: Math.max(from, exitAt ?? from), price: stop },
    style: { lineColor: '#ffffff', lineWidth: 2, lineStyle: 0, fillColor: '#ffffff', fillOpacity: 0, fillEnabled: false, showLabel: true, fontSize: 10 },
  }
}
