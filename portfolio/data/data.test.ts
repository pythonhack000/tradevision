import 'fake-indexeddb/auto'
import { createIdbAssetRepository } from './idbAssetRepository'
import { createPriceService, isStale, STALE_AFTER_MS } from './priceService'
import type { MetalAsset } from './types'

const goldInput: MetalAsset = {
  id: '', kind: 'metals', metal: 'XAU', name: 'Coin', ccy: 'USD', grams: 8, purity: { karat: 22 }, updatedAt: 0,
}

describe('idbAssetRepository', () => {
  it('upsert returns a new object with id and does not mutate input', async () => {
    const repo = createIdbAssetRepository(`test-${Math.random()}`)
    const snapshot = { ...goldInput }
    const saved = await repo.upsert(goldInput)
    expect(saved).not.toBe(goldInput)
    expect(saved.id).not.toBe('')
    expect(goldInput).toEqual(snapshot)
    expect(await repo.list()).toHaveLength(1)
    await repo.remove(saved.id)
    expect(await repo.list()).toHaveLength(0)
  })
})

describe('priceService', () => {
  beforeEach(() => localStorage.clear())

  it('falls back to the cached quote with its original asOf when fetch fails', async () => {
    let fail = false
    const fetcher = vi.fn(async () => {
      if (fail) throw new Error('offline')
      return new Response(JSON.stringify({ price: 2650.5 }))
    })
    const now = vi.fn(() => 1_000)
    const svc = createPriceService({ fetcher, now, ttlMs: 0 })
    const first = await svc.metal('XAU')
    expect(first.value).toBe(2650.5)
    fail = true
    now.mockReturnValue(999_999)
    const second = await svc.metal('XAU')
    expect(second.value).toBe(2650.5)
    expect(second.asOf).toBe(1_000)
  })

  it('rejects a malformed response when nothing is cached', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ nope: true })))
    const svc = createPriceService({ fetcher, now: () => 1, ttlMs: 0 })
    await expect(svc.metal('XAU')).rejects.toThrow(/XAU/)
  })

  it('prices stablecoins at $1 and never sends them to the exchange', async () => {
    const fetcher = vi.fn(async (url: string) => {
      expect(decodeURIComponent(url)).not.toContain('USDTUSDT')
      return new Response(JSON.stringify([{ symbol: 'BTCUSDT', lastPrice: '60000', openPrice: '58000' }]))
    })
    const svc = createPriceService({ fetcher, now: () => 1, ttlMs: 0 })
    const quote = await svc.crypto(['USDT', 'BTC'])
    expect(quote.prices).toEqual({ BTC: 60000, USDT: 1 })
    expect(quote.open24h).toEqual({ BTC: 58000, USDT: 1 })
    expect((await svc.crypto(['USDT'])).prices).toEqual({ USDT: 1 })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('isStale after 5 minutes', () => {
    const q = { value: 1, source: 's', asOf: 0 }
    expect(isStale(q, STALE_AFTER_MS - 1)).toBe(false)
    expect(isStale(q, STALE_AFTER_MS + 1)).toBe(true)
  })
})

describe('priceService slow endpoints', () => {
  beforeEach(() => localStorage.clear())

  it('peekMetals returns the cached quote synchronously', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ price: 2600 })))
    const svc = createPriceService({ fetcher, now: () => 5, ttlMs: 0 })
    expect(svc.peekMetals()).toBeNull()
    await svc.metal('XAU')
    expect(svc.peekMetals()?.prices.XAU).toBe(2600)
  })

  it('falls back to cache when the endpoint hangs past the timeout', async () => {
    let hang = false
    const fetcher = vi.fn((_url: string, init?: RequestInit) => {
      if (!hang) return Promise.resolve(new Response(JSON.stringify({ price: 2600 })))
      return new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))))
    }) as unknown as typeof fetch
    const svc = createPriceService({ fetcher, now: () => 5, ttlMs: 0, timeoutMs: 20 })
    await svc.metal('XAU')
    hang = true
    expect((await svc.metal('XAU')).value).toBe(2600)
  })
})
