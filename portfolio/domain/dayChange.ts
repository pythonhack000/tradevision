import type { Asset } from '../data/types'
import { coinsOf } from './coins'

type Quotes = { prices: Record<string, number>; open24h?: Record<string, number> }

type Move = { usd: number; base: number }

function moveOf(asset: Asset, quotes: Quotes | null): Move | null {
  if (asset.kind !== 'crypto' || !quotes?.open24h) return null
  const { prices, open24h } = quotes
  const priced = coinsOf(asset).filter((c) => prices[c.symbol] && open24h[c.symbol])
  if (!priced.length) return null
  return priced.reduce((sum, c) => ({
    usd: sum.usd + c.qty * (prices[c.symbol] - open24h[c.symbol]), base: sum.base + c.qty * open24h[c.symbol],
  }), { usd: 0, base: 0 })
}

/** USD change of one asset over the last 24h from live prices; null when there is no live price for it. */
export function assetDayChange(asset: Asset, quotes: Quotes | null): { usd: number; pct: number } | null {
  const move = moveOf(asset, quotes)
  return move && { usd: move.usd, pct: move.base > 0 ? move.usd / move.base : 0 }
}

/** Live 24h change across everything priced by the market. `base` is what those assets were worth a day ago. */
export function portfolioDayChange(assets: readonly Asset[], quotes: Quotes | null): { usd: number; pct: number } | null {
  const moves = assets.flatMap((a) => moveOf(a, quotes) ?? [])
  const usd = moves.reduce((sum, m) => sum + m.usd, 0)
  const base = moves.reduce((sum, m) => sum + m.base, 0)
  return base > 0 ? { usd, pct: usd / base } : null
}
