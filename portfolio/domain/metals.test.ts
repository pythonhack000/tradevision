import { valueAsset, netWorth, missingPriceKinds } from './valuation'
import { normalizeAsset } from '../data/normalize'
import { PURITY_OPTIONS } from './gold'
import type { Asset, MetalAsset } from '../data/types'

const RATES = { USD: 1, TJS: 10, EUR: 1, RUB: 1 }
const OZ = 31.1034768

const metal = (m: MetalAsset['metal'], grams: number, fineness: number): MetalAsset => ({
  id: m, kind: 'metals', metal: m, name: m, ccy: 'USD', grams, purity: { fineness }, updatedAt: 0,
})

describe('metals valuation', () => {
  const prices = { metals: { XAU: 2600, XAG: 30, XPT: 950, XPD: 1000 } }

  it('values silver by its own spot price', () => {
    expect(valueAsset(metal('XAG', OZ, 1000), prices, RATES)).toBeCloseTo(30)
  })
  it('applies 925 sterling purity to silver', () => {
    expect(valueAsset(metal('XAG', OZ, 925), prices, RATES)).toBeCloseTo(27.75)
  })
  it('values platinum and palladium separately', () => {
    expect(valueAsset(metal('XPT', OZ, 1000), prices, RATES)).toBeCloseTo(950)
    expect(valueAsset(metal('XPD', OZ, 500), prices, RATES)).toBeCloseTo(500)
  })
  it('flags metals when the price for that metal is missing', () => {
    expect(missingPriceKinds([metal('XPT', 10, 950)], { metals: { XAU: 2600 } })).toEqual(['metals'])
  })
})

describe('debt and other kinds', () => {
  const debt: Asset = { id: 'd', kind: 'debt', name: 'Кредит', ccy: 'TJS', value: 1000, updatedAt: 0 }
  const car: Asset = { id: 'c', kind: 'vehicle', name: 'Машина', ccy: 'USD', value: 15_000, updatedAt: 0 }

  it('subtracts debt from net worth', () => {
    expect(valueAsset(debt, { metals: {} }, RATES)).toBeCloseTo(-100)
    expect(netWorth([debt, car], { metals: {} }, RATES).totalUsd).toBeCloseTo(14_900)
  })
})

describe('normalizeAsset', () => {
  it('migrates legacy gold records to metals XAU', () => {
    const legacy = { id: 'g', kind: 'gold', name: 'Слиток', ccy: 'USD', grams: 10, purity: { karat: 24 }, updatedAt: 1 }
    expect(normalizeAsset(legacy)).toEqual({ ...legacy, kind: 'metals', metal: 'XAU' })
  })
  it('drops records it cannot read', () => {
    expect(normalizeAsset({ kind: 'nonsense' })).toBeNull()
    expect(normalizeAsset(null)).toBeNull()
  })
})

describe('purity options', () => {
  it('offers sterling for silver and 950 for platinum', () => {
    expect(PURITY_OPTIONS.XAG.map((o) => o.label)).toContain('925')
    expect(PURITY_OPTIONS.XPT.map((o) => o.label)).toContain('950')
    expect(PURITY_OPTIONS.XAU.map((o) => o.label)).toContain('21K')
  })
})

import { gainSincePurchase } from './valuation'

describe('gainSincePurchase', () => {
  const bar = (purchasePrice?: number): MetalAsset => ({ ...metal('XAU', 10, 999), purchasePrice })
  it('returns absolute and percent change against the purchase price', () => {
    expect(gainSincePurchase(bar(1000), 1180)).toEqual({ usd: 180, pct: 0.18 })
  })
  it('reports a loss as negative', () => {
    expect(gainSincePurchase(bar(1000), 900)).toEqual({ usd: -100, pct: -0.1 })
  })
  it('is null without a purchase price or for non-metal assets', () => {
    expect(gainSincePurchase(bar(undefined), 1180)).toBeNull()
    expect(gainSincePurchase({ id: 'c', kind: 'cash', name: 'c', ccy: 'USD', value: 5, updatedAt: 0 }, 5)).toBeNull()
  })
})
