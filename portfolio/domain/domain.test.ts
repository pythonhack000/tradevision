import { fineGrams, TROY_OUNCE_GRAMS } from './gold'
import { convert } from './money'
import { netWorth, valueAsset } from './valuation'
import type { ApartmentAsset, MetalAsset } from '../data/types'

const RATES = { USD: 1, TJS: 10.9, EUR: 0.92, RUB: 80 }
const PRICES = { metals: { XAU: 2700 } }

const gold = (grams: number, purity: MetalAsset['purity']): MetalAsset => ({
  id: 'g', kind: 'metals', metal: 'XAU', name: 'Bar', ccy: 'USD', grams, purity, updatedAt: 0,
})
const flat = (value: number, mortgage?: number): ApartmentAsset => ({
  id: 'a', kind: 'realEstate', name: 'Flat', ccy: 'TJS', value, mortgage, rent: 5000, updatedAt: 0,
})

describe('fineGrams', () => {
  it('converts karat', () => expect(fineGrams(10, { karat: 18 })).toBe(7.5))
  it('converts fineness', () => expect(fineGrams(10, { fineness: 585 })).toBeCloseTo(5.85))
})

describe('convert', () => {
  it('USD to TJS', () => expect(convert(100, 'USD', 'TJS', RATES)).toBeCloseTo(1090))
  it('TJS to EUR goes through USD', () => expect(convert(1090, 'TJS', 'EUR', RATES)).toBeCloseTo(92))
})

describe('valueAsset', () => {
  it('values gold by fine troy ounces', () => {
    const expected = (fineGrams(31.1034768, { karat: 24 }) / TROY_OUNCE_GRAMS) * 2700
    expect(valueAsset(gold(31.1034768, { karat: 24 }), PRICES, RATES)).toBeCloseTo(expected)
  })
  it('apartment equity is value minus mortgage in USD, rent ignored', () => {
    expect(valueAsset(flat(1_090_000, 109_000), PRICES, RATES)).toBeCloseTo(90_000)
  })
  it('negative equity is not clamped', () => {
    expect(valueAsset(flat(109_000, 218_000), PRICES, RATES)).toBeCloseTo(-10_000)
  })
})

describe('netWorth', () => {
  it('empty list gives zero everywhere', () => {
    const nw = netWorth([], PRICES, RATES)
    expect(nw.totalUsd).toBe(0)
    expect(Object.values(nw.byKind).every((v) => v === 0)).toBe(true)
  })
  it('sums by kind', () => {
    const nw = netWorth([flat(1_090_000), gold(10, { karat: 24 })], PRICES, RATES)
    expect(nw.byKind.realEstate).toBeCloseTo(100_000)
    expect(nw.totalUsd).toBeCloseTo(100_000 + nw.byKind.metals)
  })
})
