import type { Asset } from '../data/types'

type Quotes = { prices: Record<string, number>; open24h?: Record<string, number> }

/** USD change of one asset over the last 24h from live prices; null when there is no live price for it. */
export function assetDayChange(asset: Asset, quotes: Quotes | null): { usd: number; pct: number } | null {
  if (asset.kind !== 'crypto' || !quotes?.open24h) return null
  const sym = asset.symbol.toUpperCase()
  const now = quotes.prices[sym]
  const open = quotes.open24h[sym]
  if (!now || !open) return null
  return { usd: asset.qty * (now - open), pct: (now - open) / open }
}

/** Live 24h change across everything priced by the market. `base` is what those assets were worth a day ago. */
export function portfolioDayChange(assets: readonly Asset[], quotes: Quotes | null): { usd: number; pct: number } | null {
  let usd = 0
  let base = 0
  for (const a of assets) {
    const change = assetDayChange(a, quotes)
    if (!change || a.kind !== 'crypto') continue
    usd += change.usd
    base += a.qty * (quotes!.open24h![a.symbol.toUpperCase()] ?? 0)
  }
  return base > 0 ? { usd, pct: usd / base } : null
}
