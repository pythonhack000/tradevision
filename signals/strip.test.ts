import { describe, expect, it } from 'vitest'
import type { GradedCall } from './check'
import { slotsOf } from './components/CallStrip'
import { signalDrawing, signalTimeframe } from './onChart'

const DAY = 86_400
const call = (id: number): GradedCall => ({
  id, at: 0, editedAt: null, text: '', coin: 'BTC', side: 'long', entry: null, targets: [101], stop: 90, leverage: 20, control: null, breakEven: null, pnl: 1,
  outcome: { status: 'win', isLiquidated: false, entryAt: 0, entry: 100, exitAt: 60, exit: 101 },
})

describe('slotsOf', () => {
  it('leaves a gap for a missing post and none for a post without a call', () => {
    const slots = slotsOf([call(1), call(4)], new Set([1, 3, 4]), true)
    expect(slots.map((s) => ('gap' in s ? s.gap : 'call'))).toEqual(['call', 2, 'call'])
  })
  it('draws no gaps when the numbering proves nothing', () => {
    expect(slotsOf([call(1), call(9)], new Set([1, 9]), false)).toHaveLength(2)
  })
})

describe('on the chart', () => {
  it('picks a timeframe whose candles reach back to the call', () => {
    expect([3, 20, 100, 400].map((days) => signalTimeframe(call(1), days * DAY))).toEqual(['15m', '1H', '4H', '1D'])
  })
  it('draws the liquidation in place of a stop the leverage never reaches', () => {
    expect(signalDrawing(call(1), 0)).toMatchObject({ tool: 'longPosition', entryPrice: 100, stopLoss: 95, takeProfit: 101 })
  })
})
