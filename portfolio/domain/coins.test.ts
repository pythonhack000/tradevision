import { describe, expect, it } from 'vitest'
import type { CryptoAsset } from '../data/types'
import { assetDayChange, portfolioDayChange } from './dayChange'
import { valueAsset } from './valuation'

const wallet: CryptoAsset = {
  id: 'w', kind: 'crypto', name: 'TRON', ccy: 'USD', updatedAt: 0, symbol: 'USDT', qty: 100, tokens: [{ symbol: 'TRX', qty: 1000 }],
}
const quotes = { prices: { USDT: 1, TRX: 0.3 }, open24h: { USDT: 1, TRX: 0.25 } }
const rates = { USD: 1, TJS: 10, EUR: 1, RUB: 80 }

describe('a wallet with several coins', () => {
  it('is worth all of them', () => {
    expect(valueAsset(wallet, { metals: {}, crypto: quotes.prices }, rates)).toBeCloseTo(400)
  })
  it('counts only the coins that have a price', () => {
    expect(valueAsset(wallet, { metals: {}, crypto: { USDT: 1 } }, rates)).toBeCloseTo(100)
  })
  it('moves with every coin over the day', () => {
    expect(assetDayChange(wallet, quotes)?.usd).toBeCloseTo(50)
    expect(portfolioDayChange([wallet], quotes)?.pct).toBeCloseTo(50 / 350)
  })
})
