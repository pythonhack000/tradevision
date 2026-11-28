import { create } from 'zustand'
import { createIdbAssetRepository } from './data/idbAssetRepository'
import { createPriceService, type RatesQuote } from './data/priceService'
import type { Asset, Ccy, Prices, Quote, Rates } from './data/types'

export type PrimaryCcy = Extract<Ccy, 'USD' | 'TJS'>

/** Used only when live FX never loaded; shown with a stale badge (asOf 0). */
const FALLBACK_RATES: Rates = { USD: 1, TJS: 10.9, EUR: 0.92, RUB: 80 }
const SNAPSHOT_KEY = 'tb.portfolio.snapshots'
const MAX_SNAPSHOTS = 400

const CCY_KEY = 'tb.portfolio.ccy'

function readPrimaryCcy(): PrimaryCcy {
  try {
    return localStorage.getItem(CCY_KEY) === 'TJS' ? 'TJS' : 'USD'
  } catch {
    return 'USD'
  }
}

export type Snapshot = { day: string; usd: number }

const repo = createIdbAssetRepository('tradeboard-portfolio')
const prices = createPriceService()

type VaultState = {
  assets: Asset[]
  xau: Quote | null
  rates: RatesQuote
  crypto: { prices: Record<string, number>; asOf: number } | null
  primaryCcy: PrimaryCcy
  isLoading: boolean
  error: string | null
  setPrimaryCcy: (c: PrimaryCcy) => void
  init: () => Promise<void>
  refreshPrices: () => Promise<void>
  saveAsset: (a: Asset) => Promise<Asset>
  removeAsset: (id: string) => Promise<void>
}

export const usePortfolio = create<VaultState>((set, get) => ({
  assets: [],
  xau: prices.peekXau(),
  rates: prices.peekRates() ?? { rates: FALLBACK_RATES, source: 'fallback', asOf: 0 },
  crypto: null,
  primaryCcy: readPrimaryCcy(),
  isLoading: true,
  error: null,
  setPrimaryCcy: (primaryCcy) => {
    try {
      localStorage.setItem(CCY_KEY, primaryCcy)
    } catch (error) {
      console.warn('Currency not saved', error)
    }
    set({ primaryCcy })
  },
  init: async () => {
    try {
      set({ assets: await repo.list() })
    } catch (error) {
      console.error('Failed to load assets', error)
      set({ error: 'Не удалось открыть локальное хранилище. Данные на месте, но браузер не даёт к ним доступ.' })
    }
    set({ isLoading: false })
    await get().refreshPrices()
  },
  refreshPrices: async () => {
    const symbols = get()
      .assets.flatMap((a) => (a.kind === 'crypto' ? [a.symbol] : []))
    const [xau, rates, crypto] = await Promise.allSettled([
      prices.xau(),
      prices.rates(),
      prices.crypto(symbols),
    ])
    set((s) => ({
      xau: xau.status === 'fulfilled' ? xau.value : s.xau,
      rates: rates.status === 'fulfilled' ? rates.value : s.rates,
      crypto: crypto.status === 'fulfilled' ? crypto.value : s.crypto,
    }))
    ;[xau, rates, crypto].forEach((r) => {
      if (r.status === 'rejected') console.warn('Price load failed', r.reason)
    })
  },
  saveAsset: async (asset) => {
    const saved = await repo.upsert(asset)
    set((s) => ({ assets: [saved, ...s.assets.filter((a) => a.id !== saved.id)] }))
    if (saved.kind === 'crypto') void get().refreshPrices()
    return saved
  },
  removeAsset: async (id) => {
    await repo.remove(id)
    set((s) => ({ assets: s.assets.filter((a) => a.id !== id) }))
  },
}))

export function selectPrices(s: Pick<VaultState, 'xau' | 'crypto'>): Prices {
  return { xauUsdPerOz: s.xau?.value ?? 0, crypto: s.crypto?.prices }
}

export function readSnapshots(): Snapshot[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SNAPSHOT_KEY) ?? '[]')
    return Array.isArray(parsed) ? (parsed as Snapshot[]) : []
  } catch {
    return []
  }
}

export function recordSnapshot(usd: number, today = new Date().toISOString().slice(0, 10)): Snapshot[] {
  const next = [...readSnapshots().filter((s) => s.day !== today), { day: today, usd }].slice(-MAX_SNAPSHOTS)
  try {
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(next))
  } catch (error) {
    console.warn('Snapshot not saved', error)
  }
  return next
}
