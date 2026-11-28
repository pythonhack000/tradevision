export const CURRENCIES = ['USD', 'TJS', 'EUR', 'RUB'] as const
export type Ccy = (typeof CURRENCIES)[number]
/** Units of each currency per 1 USD. */
export type Rates = Record<Ccy, number>

export const KINDS = ['stocks', 'crypto', 'forex', 'gold', 'realEstate', 'cash', 'other'] as const
export type Kind = (typeof KINDS)[number]

export type Purity = { karat: number } | { fineness: number }

type Base = { id: string; name: string; ccy: Ccy; note?: string; updatedAt: number }

export type GoldAsset = Base & { kind: 'gold'; grams: number; purity: Purity; purchasePrice?: number }
export type ApartmentAsset = Base & {
  kind: 'realEstate'
  value: number
  mortgage?: number
  rent?: number
  address?: string
  areaM2?: number
}
export type CryptoAsset = Base & { kind: 'crypto'; symbol: string; qty: number }
export type ManualAsset = Base & { kind: 'stocks' | 'forex' | 'cash' | 'other'; value: number }

export type Asset = GoldAsset | ApartmentAsset | CryptoAsset | ManualAsset

export type Prices = {
  xauUsdPerOz: number
  /** USD price per unit, keyed by symbol (e.g. BTC). */
  crypto?: Record<string, number>
}

export type Quote = { value: number; source: string; asOf: number }
