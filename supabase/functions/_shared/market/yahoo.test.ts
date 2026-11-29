import { describe, expect, it } from 'vitest'
import { aggregate, pageWindow, parseYahooChart, TICKER } from './yahoo'

describe('yahoo market data', () => {
  it('turns Yahoo columns into candles and skips bars with missing prices', () => {
    const raw = { chart: { result: [{ timestamp: [10, 20, 30], indicators: { quote: [{ open: [1, null, 3], high: [2, 2, 4], low: [0.5, 1, 2], close: [1.5, 1, 3.5], volume: [100, 0, null] }] } }] } }
    expect(parseYahooChart(raw)).toEqual([
      { time: 10, open: 1, high: 2, low: 0.5, close: 1.5, volume: 100 },
      { time: 30, open: 3, high: 4, low: 2, close: 3.5, volume: 0 },
    ])
    expect(parseYahooChart({ chart: { result: null, error: 'x' } })).toEqual([])
  })

  it('builds 4h candles out of 1h ones', () => {
    const h = 3600
    const hours = [0, 1, 2, 3, 4].map((i) => ({ time: i * h, open: i, high: i + 1, low: i - 1, close: i + 0.5, volume: 1 }))
    expect(aggregate(hours, 4 * h)).toEqual([
      { time: 0, open: 0, high: 4, low: -1, close: 3.5, volume: 4 },
      { time: 4 * h, open: 4, high: 5, low: 3, close: 4.5, volume: 1 },
    ])
  })

  it('pages back from the given time by the timeframe span', () => {
    expect(pageWindow('1m', 1_000_000, 2_000_000)).toEqual({ period1: 1_000_000 - 5 * 86_400, period2: 1_000_000 })
    expect(pageWindow('1D', null, 2_000_000).period2).toBe(2_000_000)
  })

  it('accepts real tickers and rejects junk', () => {
    for (const t of ['AAPL', 'GC=F', 'EURUSD=X', 'BRK-B', '^GSPC']) expect(TICKER.test(t)).toBe(true)
    for (const t of ['aapl', 'A;B', 'X'.repeat(20), '../etc']) expect(TICKER.test(t)).toBe(false)
  })
})
