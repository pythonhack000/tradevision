import { describe, expect, it } from 'vitest'
import type { CandleData } from '../types'
import { boardReply } from './boardReply'
import { directionProblem } from './direction'

const candles = Array.from({ length: 120 }, (_, i) => {
  const mid = 50_000 + 4000 * Math.sin((i / 119) * Math.PI * 12)
  return { time: 1_700_000_000 + i * 3600, open: mid, high: mid + 400, low: mid - 400, close: mid, volume: 1 }
}) as CandleData[]

describe('boardReply', () => {
  it.each(['bullish', 'bearish', 'ranging'] as const)('never contradicts its own arrow when the market is %s', (trend) => {
    const reply = boardReply(candles, trend)!
    expect(reply).toContain('[DRAW:PATH:')
    expect(directionProblem(reply, candles.at(-1)!.close)).toBeNull()
  })

  it('says nothing without candles', () => expect(boardReply([], 'ranging')).toBeNull())
})
