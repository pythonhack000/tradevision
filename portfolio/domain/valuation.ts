import { KINDS, type Asset, type Kind, type Prices, type Rates } from '../data/types'
import { fineGrams, TROY_OUNCE_GRAMS } from './gold'
import { convert } from './money'

/** Value of one asset in USD. Real estate counts equity (value minus mortgage); rent is informational; debt is negative. */
export function valueAsset(asset: Asset, prices: Prices, rates: Rates): number {
  switch (asset.kind) {
    case 'metals':
      return (fineGrams(asset.grams, asset.purity) / TROY_OUNCE_GRAMS) * (prices.metals[asset.metal] ?? 0)
    case 'debt':
      return -convert(asset.value, asset.ccy, 'USD', rates)
    case 'realEstate':
      return convert(asset.value - (asset.mortgage ?? 0), asset.ccy, 'USD', rates)
    case 'crypto':
      return asset.qty * (prices.crypto?.[asset.symbol.toUpperCase()] ?? 0)
    default:
      return convert(asset.value, asset.ccy, 'USD', rates)
  }
}

export type NetWorth = { totalUsd: number; byKind: Record<Kind, number> }

export function emptyByKind(): Record<Kind, number> {
  return Object.fromEntries(KINDS.map((k) => [k, 0])) as Record<Kind, number>
}

export function netWorth(assets: readonly Asset[], prices: Prices, rates: Rates): NetWorth {
  const byKind = assets.reduce((acc, asset) => {
    return { ...acc, [asset.kind]: acc[asset.kind] + valueAsset(asset, prices, rates) }
  }, emptyByKind())
  const totalUsd = Object.values(byKind).reduce((sum, v) => sum + v, 0)
  return { totalUsd, byKind }
}

/** Allocation shares over positive values only; negative equity never inflates other shares. */
export function allocationShares(byKind: Record<Kind, number>): Record<Kind, number> {
  const positiveTotal = Object.values(byKind).reduce((s, v) => s + Math.max(0, v), 0)
  return Object.fromEntries(
    KINDS.map((k) => [k, positiveTotal > 0 ? Math.max(0, byKind[k]) / positiveTotal : 0]),
  ) as Record<Kind, number>
}

/** Kinds whose assets are currently valued at 0 because a live price is missing. */
export function missingPriceKinds(assets: readonly Asset[], prices: Prices): Kind[] {
  const missing = new Set<Kind>()
  for (const a of assets) {
    if (a.kind === 'metals' && !((prices.metals[a.metal] ?? 0) > 0)) missing.add('metals')
    if (a.kind === 'crypto' && !(prices.crypto?.[a.symbol.toUpperCase()] ?? 0)) missing.add('crypto')
  }
  return KINDS.filter((k) => missing.has(k))
}

export type Gain = { usd: number; pct: number }

/** Change since purchase for assets that record what was paid (metals today). Null when unknown. */
export function gainSincePurchase(asset: Asset, valueUsd: number): Gain | null {
  if (asset.kind !== 'metals' || !asset.purchasePrice || asset.purchasePrice <= 0) return null
  const usd = valueUsd - asset.purchasePrice
  return { usd, pct: Math.round((usd / asset.purchasePrice) * 10_000) / 10_000 }
}
