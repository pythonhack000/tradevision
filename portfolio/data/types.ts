export const CURRENCIES = ['USD', 'TJS', 'EUR', 'RUB'] as const
export type Ccy = (typeof CURRENCIES)[number]
/** Units of each currency per 1 USD. */
export type Rates = Record<Ccy, number>

export const KINDS = ['stocks', 'crypto', 'forex', 'metals', 'realEstate', 'vehicle', 'business', 'cash', 'other', 'debt'] as const
export type Kind = (typeof KINDS)[number]

export const METALS = ['XAU', 'XAG', 'XPT', 'XPD'] as const
export type Metal = (typeof METALS)[number]

export type Purity = { karat: number } | { fineness: number }

/** `invested`: what was paid in total, in the asset's currency; turns on profit tracking. */
type Base = { id: string; name: string; ccy: Ccy; note?: string; updatedAt: number; invested?: number }

export type MetalAsset = Base & { kind: 'metals'; metal: Metal; grams: number; purity: Purity; purchasePrice?: number }
export type ApartmentAsset = Base & {
  kind: 'realEstate'
  value: number
  mortgage?: number
  rent?: number
  address?: string
  areaM2?: number
}
export type Coin = { symbol: string; qty: number }
/** A wallet is a crypto asset with a public address: its `qty` is read from the chain, not typed in. */
export type CryptoAsset = Base & {
  kind: 'crypto'; symbol: string; qty: number
  /** Other coins on the same address, read from the chain with it. */
  tokens?: readonly Coin[]
  address?: string; chain?: 'btc' | 'eth' | 'sol' | 'ton' | 'tron'; syncedAt?: number
}
export type ManualKind = 'stocks' | 'forex' | 'cash' | 'other' | 'vehicle' | 'business' | 'debt'
export type ManualAsset = Base & { kind: ManualKind; value: number }

export type Asset = MetalAsset | ApartmentAsset | CryptoAsset | ManualAsset

export type Prices = {
  /** USD per troy ounce of pure metal. */
  metals: Partial<Record<Metal, number>>
  /** USD price per unit, keyed by symbol (e.g. BTC). */
  crypto?: Record<string, number>
}

export type Quote = { value: number; source: string; asOf: number }
