import 'fake-indexeddb/auto'
import { createIdbAssetRepository } from './idbAssetRepository'
import { createPriceService, isStale, STALE_AFTER_MS } from './priceService'
import type { GoldAsset } from './types'

const goldInput: GoldAsset = {
  id: '', kind: 'gold', name: 'Coin', ccy: 'USD', grams: 8, purity: { karat: 22 }, updatedAt: 0,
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
    const first = await svc.xau()
    expect(first.value).toBe(2650.5)
    fail = true
    now.mockReturnValue(999_999)
    const second = await svc.xau()
    expect(second.value).toBe(2650.5)
    expect(second.asOf).toBe(1_000)
  })

  it('rejects a malformed response when nothing is cached', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ nope: true })))
    const svc = createPriceService({ fetcher, now: () => 1, ttlMs: 0 })
    await expect(svc.xau()).rejects.toThrow(/XAU/)
  })

  it('isStale after 5 minutes', () => {
    const q = { value: 1, source: 's', asOf: 0 }
    expect(isStale(q, STALE_AFTER_MS - 1)).toBe(false)
    expect(isStale(q, STALE_AFTER_MS + 1)).toBe(true)
  })
})

describe('priceService slow endpoints', () => {
  beforeEach(() => localStorage.clear())

  it('peekXau returns the cached quote synchronously', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ price: 2600 })))
    const svc = createPriceService({ fetcher, now: () => 5, ttlMs: 0 })
    expect(svc.peekXau()).toBeNull()
    await svc.xau()
    expect(svc.peekXau()?.value).toBe(2600)
  })

  it('falls back to cache when the endpoint hangs past the timeout', async () => {
    let hang = false
    const fetcher = vi.fn((_url: string, init?: RequestInit) => {
      if (!hang) return Promise.resolve(new Response(JSON.stringify({ price: 2600 })))
      return new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))))
    }) as unknown as typeof fetch
    const svc = createPriceService({ fetcher, now: () => 5, ttlMs: 0, timeoutMs: 20 })
    await svc.xau()
    hang = true
    expect((await svc.xau()).value).toBe(2600)
  })
})
