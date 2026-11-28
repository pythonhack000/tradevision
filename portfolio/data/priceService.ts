import { CURRENCIES, METALS, type Metal, type Quote, type Rates } from './types'

export const STALE_AFTER_MS = 5 * 60 * 1000
const DEFAULT_TTL_MS = 60 * 1000
const DEFAULT_TIMEOUT_MS = 8000
const CACHE_PREFIX = 'tb.quote.'

const METAL_URL = 'https://api.gold-api.com/price/'
const FX_URL = 'https://open.er-api.com/v6/latest/USD'
const BINANCE_TICKER_URL = 'https://api.binance.com/api/v3/ticker/price'

export type RatesQuote = { rates: Rates; source: string; asOf: number }

export type MetalsQuote = { prices: Partial<Record<Metal, number>>; source: string; asOf: number }

export type PriceService = {
  /** Last cached values, synchronously, for instant first paint (may be stale). */
  peekMetals(): MetalsQuote | null
  peekRates(): RatesQuote | null
  /** One metal's USD price per troy ounce. */
  metal(m: Metal): Promise<Quote>
  /** All metals; a metal that fails keeps its cached price or is left out. */
  metals(): Promise<MetalsQuote>
  rates(): Promise<RatesQuote>
  /** USD prices for crypto symbols like BTC, ETH. */
  crypto(symbols: readonly string[]): Promise<{ prices: Record<string, number>; source: string; asOf: number }>
}

type Deps = { fetcher?: typeof fetch; now?: () => number; ttlMs?: number; timeoutMs?: number }

function mergeMetals(quotes: (Quote | null)[]): MetalsQuote | null {
  const entries = METALS.flatMap((m, i) => (quotes[i] ? [[m, quotes[i]] as const] : []))
  if (entries.length === 0) return null
  return {
    prices: Object.fromEntries(entries.map(([m, q]) => [m, q.value])),
    source: entries[0][1].source,
    asOf: Math.min(...entries.map(([, q]) => q.asOf)),
  }
}

export function isStale(quote: { asOf: number }, now = Date.now()): boolean {
  return now - quote.asOf > STALE_AFTER_MS
}

function readCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function writeCache(key: string, value: unknown) {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(value))
  } catch (error) {
    console.warn('Price cache write failed', error)
  }
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

export function createPriceService({
  fetcher = fetch.bind(globalThis),
  now = Date.now,
  ttlMs = DEFAULT_TTL_MS,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}: Deps = {}): PriceService {
  async function cached<T extends { asOf: number }>(key: string, load: () => Promise<T>): Promise<T> {
    const hit = readCache<T>(key)
    if (hit && now() - hit.asOf < ttlMs) return hit
    try {
      const fresh = await load()
      writeCache(key, fresh)
      return fresh
    } catch (error) {
      if (hit) {
        console.warn(`Using cached ${key}`, error)
        return hit
      }
      throw error
    }
  }

  async function getJson(url: string): Promise<unknown> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const res = await fetcher(url, { signal: controller.signal })
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
      return await res.json()
    } finally {
      clearTimeout(timer)
    }
  }

  function loadMetal(m: Metal): Promise<Quote> {
    return cached(`metal.${m}`, async () => {
      const body = (await getJson(METAL_URL + m)) as { price?: unknown }
      if (!isFiniteNumber(body.price) || body.price <= 0) throw new Error(`Malformed ${m} response`)
      return { value: body.price, source: 'gold-api.com', asOf: now() }
    })
  }

  return {
    peekMetals: () => mergeMetals(METALS.map((m) => readCache<Quote>(`metal.${m}`))),
    peekRates: () => readCache<RatesQuote>('rates'),
    metal: (m) => loadMetal(m),
    metals: async () => {
      const results = await Promise.allSettled(METALS.map((m) => loadMetal(m)))
      const merged = mergeMetals(results.map((r) => (r.status === 'fulfilled' ? r.value : null)))
      if (!merged) throw new Error('No metal prices available')
      return merged
    },
    rates: () =>
      cached('rates', async () => {
        const body = (await getJson(FX_URL)) as { rates?: Record<string, unknown> }
        const rates = Object.fromEntries(
          CURRENCIES.map((c) => {
            const v = body.rates?.[c]
            if (!isFiniteNumber(v) || v <= 0) throw new Error(`Malformed FX response: ${c}`)
            return [c, v]
          }),
        ) as Rates
        return { rates, source: 'open.er-api.com', asOf: now() }
      }),
    crypto: (symbols) => {
      const list = [...new Set(symbols.map((s) => s.toUpperCase()))].sort()
      if (list.length === 0) return Promise.resolve({ prices: {}, source: 'binance', asOf: now() })
      return cached(`crypto.${list.join(',')}`, async () => {
        const pairs = JSON.stringify(list.map((s) => `${s}USDT`))
        const body = (await getJson(`${BINANCE_TICKER_URL}?symbols=${encodeURIComponent(pairs)}`)) as unknown
        if (!Array.isArray(body)) throw new Error('Malformed crypto response')
        const prices = Object.fromEntries(
          body
            .filter((t): t is { symbol: string; price: string } => typeof t?.symbol === 'string')
            .map((t) => [t.symbol.replace(/USDT$/, ''), Number(t.price)])
            .filter(([, p]) => Number.isFinite(p)),
        )
        return { prices, source: 'binance', asOf: now() }
      })
    },
  }
}
