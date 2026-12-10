import type { Coin, CryptoAsset } from '../data/types'

/** Everything a crypto asset holds: its main coin, then the others on the same address. */
export function coinsOf(asset: CryptoAsset): Coin[] {
  return [{ symbol: asset.symbol, qty: asset.qty }, ...(asset.tokens ?? [])].map((c) => ({ ...c, symbol: c.symbol.toUpperCase() }))
}
