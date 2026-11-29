import { describe, expect, it } from 'vitest'
import { mergeOlder, parseKlines, prependedCount } from './history'

const c = (time: number) => ({ time, open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 })

describe('history paging', () => {
  it('parses Binance klines into candles in seconds and drops broken rows', () => {
    expect(parseKlines([[60_000, '1', '2', '0.5', '1.5', '10', 0], ['x'], [120_000, 'a', '2', '1', '1', '1']])).toEqual([c(60)])
    expect(parseKlines({ code: -1 })).toEqual([])
  })

  it('puts an older page in front without duplicates or overlap', () => {
    const merged = mergeOlder([c(40), c(20), c(30), c(30), c(50)], [c(50), c(60)])
    expect(merged.map((x) => x.time)).toEqual([20, 30, 40, 50, 60])
  })

  it('counts how many candles were added in front', () => {
    expect(prependedCount(50, [c(20), c(30), c(50)])).toBe(2)
    expect(prependedCount(undefined, [c(1)])).toBe(0)
    expect(prependedCount(99, [c(1)])).toBe(0)
  })
})
