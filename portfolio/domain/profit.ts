import type { Asset, Prices, Rates } from '../data/types'
import { costBasisUsd, gainSincePurchase, valueAsset } from './valuation'

export type PortfolioProfit = {
  /** What the tracked assets cost, USD. */
  investedUsd: number
  /** What the same assets are worth now, USD. */
  worthUsd: number
  gainUsd: number
  /** Share, 0.1 = +10%. */
  pct: number
  /** Assets with a known cost, out of all non-debt assets. */
  tracked: number
  total: number
}

/** Profit across every asset whose cost is known; the rest are counted so the UI can say what is missing. */
export function portfolioProfit(assets: readonly Asset[], prices: Prices, rates: Rates): PortfolioProfit {
  const holdings = assets.filter((a) => a.kind !== 'debt')
  const acc = holdings.reduce(
    (sum, asset) => {
      const cost = costBasisUsd(asset, rates)
      const gain = gainSincePurchase(asset, valueAsset(asset, prices, rates), rates)
      if (cost === null || !gain) return sum
      return { invested: sum.invested + cost, gain: sum.gain + gain.usd, tracked: sum.tracked + 1 }
    },
    { invested: 0, gain: 0, tracked: 0 },
  )
  return {
    investedUsd: acc.invested,
    worthUsd: acc.invested + acc.gain,
    gainUsd: acc.gain,
    pct: acc.invested > 0 ? acc.gain / acc.invested : 0,
    tracked: acc.tracked,
    total: holdings.length,
  }
}

export type Snapshot = { day: string; usd: number }

/** Change against the newest snapshot that is at least `days` old. Null when history is too short. */
export function periodChange(history: readonly Snapshot[], days: number, today: string): { usd: number; pct: number } | null {
  if (history.length < 2) return null
  const cutoff = new Date(`${today}T00:00:00Z`)
  cutoff.setUTCDate(cutoff.getUTCDate() - days)
  const limit = cutoff.toISOString().slice(0, 10)
  const base = [...history].reverse().find((s) => s.day <= limit)
  const last = history[history.length - 1]
  if (!base || base.usd === 0 || base === last) return null
  return { usd: last.usd - base.usd, pct: (last.usd - base.usd) / Math.abs(base.usd) }
}
