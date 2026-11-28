import { allocationShares, missingPriceKinds } from './valuation'
import { positionsAfterOrder } from './heat'
import { emptyByKind } from './valuation'
import type { Asset } from '../data/types'

describe('allocationShares', () => {
  it('uses only positive values as the denominator', () => {
    const s = allocationShares({ ...emptyByKind(), realEstate: -10_000, cash: 20_000 })
    expect(s.cash).toBe(1)
    expect(s.realEstate).toBe(0)
  })
  it('all zero gives zero shares', () => {
    expect(Object.values(allocationShares(emptyByKind())).every((v) => v === 0)).toBe(true)
  })
})

describe('missingPriceKinds', () => {
  const gold: Asset = { id: 'g', kind: 'metals', metal: 'XAU', name: 'g', ccy: 'USD', grams: 1, purity: { karat: 24 }, updatedAt: 0 }
  const btc: Asset = { id: 'b', kind: 'crypto', name: 'b', ccy: 'USD', symbol: 'BTC', qty: 1, updatedAt: 0 }
  it('flags gold when XAU is missing and crypto when its symbol has no price', () => {
    expect(missingPriceKinds([gold, btc], { metals: {}, crypto: {} })).toEqual(['crypto', 'metals'])
  })
  it('is empty when prices exist', () => {
    expect(missingPriceKinds([gold, btc], { metals: { XAU: 2600 }, crypto: { BTC: 90_000 } })).toEqual([])
  })
})

describe('positionsAfterOrder', () => {
  it('adds to the same position instead of the whole kind', () => {
    const before = [
      { key: 'BTC', kind: 'crypto' as const, usd: 50 },
      { key: 'ETH', kind: 'crypto' as const, usd: 50 },
    ]
    const after = positionsAfterOrder(before, { key: 'BTC', kind: 'crypto', deltaUsd: 50 })
    expect(after.find((p) => p.key === 'BTC')?.usd).toBe(100)
    expect(before[0].usd).toBe(50)
  })
  it('creates a new position when none exists', () => {
    expect(positionsAfterOrder([], { key: 'SOL', kind: 'crypto', deltaUsd: 10 })).toEqual([{ key: 'SOL', kind: 'crypto', usd: 10 }])
  })
})
