import { describe, expect, it } from 'vitest'
import { atMarketScale, fixThousands } from './priceScale'

describe('price scale', () => {
  it('reads a thousands separator slip at the market price', () => {
    expect(fixThousands(62.262, 48_476)).toBeCloseTo(62_262)
    expect(atMarketScale({ type: 'PATH', prices: [48.48, 62.26] }, 48_476)).toEqual({ type: 'PATH', prices: [48_480, 62_260] })
  })

  it('leaves real prices alone, deep targets and cheap coins included', () => {
    expect(fixThousands(62_262, 48_476)).toBe(62_262)
    expect(fixThousands(9_000, 48_476)).toBe(9_000)
    expect(fixThousands(0.12, 0.15)).toBe(0.12)
    expect(fixThousands(62.2, 150)).toBe(62.2)
  })
})
