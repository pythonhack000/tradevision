import { useMemo } from 'react'
import { missingPriceKinds, netWorth, valueAsset } from './domain/valuation'
import { heatLevel, liquidConcentration, type Heat, type Position } from './domain/heat'
import { selectPrices, usePortfolio } from './store'

export function useNetWorth() {
  const assets = usePortfolio((s) => s.assets)
  const metals = usePortfolio((s) => s.metals)
  const crypto = usePortfolio((s) => s.crypto)
  const rates = usePortfolio((s) => s.rates.rates)
  return useMemo(() => {
    const prices = selectPrices({ metals, crypto })
    const nw = netWorth(assets, prices, rates)
    const positions: Position[] = assets.map((a) => ({
      key: a.kind === 'crypto' ? a.symbol.toUpperCase() : a.id,
      kind: a.kind,
      usd: valueAsset(a, prices, rates),
    }))
    // Phase 1a has no broker data: leverage, margin and daily loss are 0 until adapters land.
    const heat: Heat = heatLevel({
      leverage: 0,
      marginUsage: 0,
      dailyLossPct: 0,
      maxPositionShare: liquidConcentration(positions),
    })
    return { ...nw, prices, rates, heat, positions, missing: missingPriceKinds(assets, prices) }
  }, [assets, metals, crypto, rates])
}
