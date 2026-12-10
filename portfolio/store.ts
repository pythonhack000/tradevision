import { tr } from '../utils/i18n'
import { create } from 'zustand'
import { createIdbAssetRepository } from './data/idbAssetRepository'
import { createPriceService, type MetalsQuote, type RatesQuote } from './data/priceService'
import type { Asset, Ccy, Coin, CryptoAsset, Prices, Rates } from './data/types'
import { CHAIN_INFO, detectChain, fetchWalletBalance, fetchWalletTokens, type Chain } from './data/walletService'
import { coinsOf } from './domain/coins'
import { portfolioProfit } from './domain/profit'

export type PrimaryCcy = Extract<Ccy, 'USD' | 'TJS'>

/** Used only when live FX never loaded; shown with a stale badge (asOf 0). */
const FALLBACK_RATES: Rates = { USD: 1, TJS: 10.9, EUR: 0.92, RUB: 80 }
const SNAPSHOT_KEY = 'tb.portfolio.snapshots'
const MAX_SNAPSHOTS = 400

const CCY_KEY = 'tb.portfolio.ccy'
/** Smaller balance changes are rounding noise from the node, not a transfer. */
const MIN_WALLET_MOVE = 1e-8

function readPrimaryCcy(): PrimaryCcy {
  try {
    return localStorage.getItem(CCY_KEY) === 'TJS' ? 'TJS' : 'USD'
  } catch {
    return 'USD'
  }
}

/** One day of history; `investedUsd` exists from the day the user started recording what they paid. */
export type Snapshot = { day: string; usd: number; investedUsd?: number }
/** A wallet balance that changed between two reads of the chain. */
export type WalletMove = { id: string; name: string; symbol: string; delta: number; at: number }

const repo = createIdbAssetRepository('tradeboard-portfolio')
const prices = createPriceService()

type VaultState = {
  assets: Asset[]
  metals: MetalsQuote | null
  rates: RatesQuote
  crypto: { prices: Record<string, number>; open24h?: Record<string, number>; asOf: number } | null
  /** Balance changes found by the latest wallet refresh; replaced on every refresh. */
  walletMoves: WalletMove[]
  isReadingWallets: boolean
  primaryCcy: PrimaryCcy
  isLoading: boolean
  error: string | null
  setPrimaryCcy: (c: PrimaryCcy) => void
  init: () => Promise<void>
  refreshPrices: () => Promise<void>
  saveAsset: (a: Asset) => Promise<Asset>
  removeAsset: (id: string) => Promise<void>
  /** Adds a wallet by public address; the balance is read from the chain right away. */
  addWallet: (address: string, name?: string) => Promise<CryptoAsset>
  /** Re-reads every wallet's balance; failures keep the last known balance. Returns how many failed. */
  refreshWallets: () => Promise<number>
}

/** Extra coins are a bonus: when they cannot be read, the wallet keeps the last known ones. */
function readTokens(chain: Chain, address: string, last: readonly Coin[] = []): Promise<readonly Coin[]> {
  return fetchWalletTokens(chain, address).catch((error: unknown) => {
    console.warn('Wallet tokens not read', error)
    return last
  })
}

export const usePortfolio = create<VaultState>((set, get) => ({
  assets: [],
  metals: prices.peekMetals(),
  rates: prices.peekRates() ?? { rates: FALLBACK_RATES, source: 'fallback', asOf: 0 },
  crypto: null,
  walletMoves: [],
  isReadingWallets: false,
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
      set({ error: tr('Не удалось открыть локальное хранилище. Данные на месте, но браузер не даёт к ним доступ.') })
    }
    set({ isLoading: false })
    await Promise.all([get().refreshPrices(), get().refreshWallets()])
  },
  refreshPrices: async () => {
    const symbols = get().assets.flatMap((a) => (a.kind === 'crypto' ? coinsOf(a).map((c) => c.symbol) : []))
    const [metals, rates, crypto] = await Promise.allSettled([
      prices.metals(),
      prices.rates(),
      prices.crypto(symbols),
    ])
    set((s) => ({
      metals: metals.status === 'fulfilled' ? metals.value : s.metals,
      rates: rates.status === 'fulfilled' ? rates.value : s.rates,
      crypto: crypto.status === 'fulfilled' ? crypto.value : s.crypto,
    }))
    ;[metals, rates, crypto].forEach((r) => {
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
  addWallet: async (rawAddress, name) => {
    const address = rawAddress.trim()
    const chain = detectChain(address)
    if (!chain) throw new Error('unknown_address')
    if (get().assets.some((a) => a.kind === 'crypto' && a.address === address)) throw new Error('duplicate_address')
    const [qty, tokens] = await Promise.all([fetchWalletBalance(chain, address), readTokens(chain, address)])
    const { symbol, label } = CHAIN_INFO[chain]
    const wallet: CryptoAsset = {
      id: '', kind: 'crypto', symbol, qty, tokens, address, chain, syncedAt: Date.now(),
      name: name?.trim() || `${label} ${address.slice(0, 4)}…${address.slice(-4)}`, ccy: 'USD', updatedAt: 0,
    }
    return (await get().saveAsset(wallet)) as CryptoAsset
  },
  refreshWallets: async () => {
    if (get().isReadingWallets) return 0
    const wallets = get().assets.filter((a): a is CryptoAsset => a.kind === 'crypto' && !!a.address && !!a.chain)
    if (!wallets.length) return 0
    set({ isReadingWallets: true })
    try {
      const results = await Promise.allSettled(wallets.map(async (w) => {
        const [qty, tokens] = await Promise.all([fetchWalletBalance(w.chain!, w.address!), readTokens(w.chain!, w.address!, w.tokens)])
        return { id: w.id, qty, tokens, syncedAt: Date.now() }
      }))
      const reads = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
      results.forEach((r) => r.status === 'rejected' && console.warn('Wallet balance not refreshed', r.reason))
      // Merged onto the assets as they are now: one may have been renamed or removed while the chain was answering.
      const fresh = get().assets.flatMap((a) => {
        const read = reads.find((r) => r.id === a.id)
        return read && a.kind === 'crypto' ? [{ ...a, ...read }] : []
      })
      const moves: WalletMove[] = fresh.flatMap((w) => {
        const delta = w.qty - (wallets.find((o) => o.id === w.id)?.qty ?? w.qty)
        return Math.abs(delta) > MIN_WALLET_MOVE ? [{ id: w.id, name: w.name, symbol: w.symbol, delta, at: Date.now() }] : []
      })
      set((s) => ({
        assets: s.assets.map((a) => fresh.find((w) => w.id === a.id) ?? a),
        ...(moves.length ? { walletMoves: moves } : {}),
      }))
      await Promise.all(fresh.map((w) => repo.upsert(w)))
      const known = get().crypto?.prices ?? {}
      if (fresh.some((w) => coinsOf(w).some((c) => !(c.symbol in known)))) await get().refreshPrices()
      return results.length - reads.length
    } finally {
      set({ isReadingWallets: false })
    }
  },
}))

export function selectPrices(s: Pick<VaultState, 'metals' | 'crypto'>): Prices {
  return { metals: s.metals?.prices ?? {}, crypto: s.crypto?.prices }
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
  // What was paid for the assets with a known cost, so the chart can show worth against money put in.
  const s = usePortfolio.getState()
  const profit = portfolioProfit(s.assets, selectPrices(s), s.rates.rates)
  const snapshot: Snapshot = profit.tracked > 0 ? { day: today, usd, investedUsd: Math.round(profit.investedUsd) } : { day: today, usd }
  const next = [...readSnapshots().filter((x) => x.day !== today), snapshot].slice(-MAX_SNAPSHOTS)
  try {
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(next))
  } catch (error) {
    console.warn('Snapshot not saved', error)
  }
  return next
}
