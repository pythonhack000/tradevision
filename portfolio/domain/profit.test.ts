import { describe, expect, it } from 'vitest'
import type { Asset, Rates } from '../data/types'
import { periodChange, portfolioProfit } from './profit'

const rates: Rates = { USD: 1, TJS: 10, EUR: 1, RUB: 100 }
const prices = { metals: { XAU: 3110.34768 }, crypto: { BTC: 60_000 } }

describe('portfolioProfit', () => {
  it('sums profit over assets with a known cost and counts the rest', () => {
    const assets: Asset[] = [
      { id: 'b', kind: 'crypto', name: 'BTC', symbol: 'BTC', qty: 0.5, ccy: 'USD', updatedAt: 0, invested: 20_000 },
      { id: 'c', kind: 'cash', name: 'Сомони', value: 50_000, ccy: 'TJS', updatedAt: 0, invested: 40_000 },
      { id: 'x', kind: 'business', name: 'Магазин', value: 1000, ccy: 'USD', updatedAt: 0 },
      { id: 'd', kind: 'debt', name: 'Кредит', value: 500, ccy: 'USD', updatedAt: 0, invested: 500 },
    ]
    expect(portfolioProfit(assets, prices, rates)).toEqual({
      investedUsd: 24_000, worthUsd: 35_000, gainUsd: 11_000, pct: 11_000 / 24_000, tracked: 2, total: 3,
    })
  })

  it('values real estate at its full price, not equity, against what was paid', () => {
    const flat: Asset = { id: 'f', kind: 'realEstate', name: 'Квартира', value: 600_000, mortgage: 300_000, ccy: 'TJS', updatedAt: 0, invested: 500_000 }
    expect(portfolioProfit([flat], prices, rates).gainUsd).toBe(10_000)
  })

  it('keeps the older USD purchase price on metals', () => {
    const bar: Asset = { id: 'g', kind: 'metals', name: 'Слиток', metal: 'XAU', grams: 31.1034768, purity: { fineness: 1000 }, ccy: 'USD', updatedAt: 0, purchasePrice: 3000 }
    expect(portfolioProfit([bar], prices, rates).gainUsd).toBeCloseTo(110.35, 1)
  })
})

describe('periodChange', () => {
  const history = [
    { day: '2026-10-01', usd: 1000 },
    { day: '2026-11-21', usd: 1200 },
    { day: '2026-11-27', usd: 1100 },
    { day: '2026-11-28', usd: 1320 },
  ]
  it('compares with the newest snapshot old enough for the period', () => {
    expect(periodChange(history, 1, '2026-11-28')).toEqual({ usd: 220, pct: 0.2 })
    expect(periodChange(history, 7, '2026-11-28')?.usd).toBe(120)
    expect(periodChange(history, 30, '2026-11-28')?.usd).toBe(320)
  })
  it('is null when history does not reach back that far', () => {
    expect(periodChange(history, 365, '2026-11-28')).toBeNull()
  })
})
