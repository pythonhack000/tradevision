import { describe, expect, it } from 'vitest'
import type { Asset } from '../data/types'
import { assetDayChange, portfolioDayChange } from './dayChange'

const quotes = { prices: { BTC: 60_000, USDT: 1 }, open24h: { BTC: 50_000, USDT: 1 } }
const btc: Asset = { id: 'b', kind: 'crypto', name: 'BTC', symbol: 'BTC', qty: 0.5, ccy: 'USD', updatedAt: 0 }
const usdt: Asset = { id: 'u', kind: 'crypto', name: 'USDT', symbol: 'USDT', qty: 1000, ccy: 'USD', updatedAt: 0 }
const cash: Asset = { id: 'c', kind: 'cash', name: 'Нал', value: 100, ccy: 'USD', updatedAt: 0 }

describe('dayChange', () => {
  it('prices the move of one coin over 24h', () => {
    expect(assetDayChange(btc, quotes)).toEqual({ usd: 5000, pct: 0.2 })
    expect(assetDayChange(cash, quotes)).toBeNull()
  })

  it('sums the move against what market-priced assets were worth a day ago', () => {
    expect(portfolioDayChange([btc, usdt, cash], quotes)).toEqual({ usd: 5000, pct: 5000 / 26_000 })
  })

  it('is null without day-old prices', () => {
    expect(portfolioDayChange([btc], { prices: quotes.prices })).toBeNull()
  })
})
