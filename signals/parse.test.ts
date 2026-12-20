import { describe, expect, it } from 'vitest'
import { claimedRate, parsePrice, parseSignal } from './parse'

describe('parsePrice', () => {
  it.each([['64,200', 64200], ['64,200.5', 64200.5], ['0.0234', 0.0234], ['64.2k', 64200], ['$3,1', 3.1], ['2450.', 2450]])('reads %s', (raw, value) => {
    expect(parsePrice(raw)).toBe(value)
  })
})

describe('parseSignal', () => {
  it('reads the usual English layout with numbered targets', () => {
    expect(parseSignal('🚀 #BTCUSDT LONG\nLeverage: 20x\nEntry: 64,000 - 64,500\nTP1: 65,200\nTP2: 66,000\nTP3: 68,000\nStop Loss: 62,900')).toEqual({
      coin: 'BTC', side: 'long', entry: { low: 64000, high: 64500 }, targets: [65200, 66000, 68000], stop: 62900, leverage: 20,
    })
  })

  it('reads a Russian call', () => {
    expect(parseSignal('SOL/USDT ШОРТ\nПлечо 10х\nВход: 182.5\nТейки: 179 / 175.4 / 170\nСтоп: 190')).toEqual({
      coin: 'SOL', side: 'short', entry: { low: 182.5, high: 182.5 }, targets: [179, 175.4, 170], stop: 190, leverage: 10,
    })
  })

  it('reads one line typed by hand', () => {
    expect(parseSignal('ETH long 3000 tp 3060 sl 2700 x25')).toEqual({
      coin: 'ETH', side: 'long', entry: { low: 3000, high: 3000 }, targets: [3060], stop: 2700, leverage: 25,
    })
  })

  it('keeps numbered lists of targets out of the prices', () => {
    expect(parseSignal('$AVAX buy at 30\nTargets:\n1) 31\n2) 32.5\nSL 27')?.targets).toEqual([31, 32.5])
  })

  it('takes the side from the prices when no word names it', () => {
    expect(parseSignal('LINK/USDT\nEntry 20\nTarget 19\nStop 21')?.side).toBe('short')
  })

  it('leaves the stop empty when the call has none', () => {
    expect(parseSignal('DOGEUSDT LONG entry 0.21 target 0.22')?.stop).toBeNull()
  })

  it('reads a market entry', () => {
    expect(parseSignal('BTCUSDT long по рынку, цель 70000, стоп 64000')).toMatchObject({ entry: null, targets: [70000], stop: 64000 })
  })

  it.each(['Join our VIP! 94% win rate, only $49 a month', 'BTC is looking strong today', 'TP1 hit ✅ +45% profit', 'Good morning everyone', 'BTCUSDT LONG\nTP1 65000 hit', '#SOLUSDT шорт: тейк 175 взят, +32%'])('ignores %s', (text) => {
    expect(parseSignal(text)).toBeNull()
  })
})

describe('claimedRate', () => {
  it('finds the boldest claim in either language', () => {
    expect(claimedRate(['Our accuracy is 87%', 'VIP: 94% win rate', 'точность 91%'])).toBe(0.94)
  })
  it('does not take profit for accuracy', () => {
    expect(claimedRate(['+45% profit on SOL'])).toBeNull()
  })
})
