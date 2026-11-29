import { afterEach, describe, expect, it, vi } from 'vitest'
import { callCloud } from './cloudAI'

const messages = [{ role: 'user' as const, content: 'Что с BTC?' }]

function mockFetch(impl: () => Promise<Response>) {
  const fn = vi.fn(impl)
  vi.stubGlobal('fetch', fn)
  return fn
}

afterEach(() => vi.unstubAllGlobals())

describe('callCloud', () => {
  it('returns an AIResponse with provider cloud and the combined model', async () => {
    mockFetch(async () => new Response(JSON.stringify({ text: 'Держи уровень 94к', provider: 'groq', model: 'openai/gpt-oss-120b', remembered: [] })))
    const res = await callCloud(messages, '', 'BTCUSDT')
    expect(res?.text).toBe('Держи уровень 94к')
    expect(res?.provider).toBe('cloud')
    expect(res?.model).toBe('groq/openai/gpt-oss-120b')
  })

  it('returns null on a fallback answer', async () => {
    mockFetch(async () => new Response(JSON.stringify({ fallback: 'local', reason: 'all_failed' })))
    expect(await callCloud(messages, '', null)).toBeNull()
  })

  it('returns null on a network error or a non-2xx status', async () => {
    mockFetch(async () => { throw new TypeError('offline') })
    expect(await callCloud(messages, '', null)).toBeNull()
    mockFetch(async () => new Response('{}', { status: 500 }))
    expect(await callCloud(messages, '', null)).toBeNull()
  })

  it('sends the device key, messages, personal context and symbol', async () => {
    const fetch = mockFetch(async () => new Response(JSON.stringify({ text: 'x', provider: 'groq', model: 'm' })))
    await callCloud(messages, 'журнал', 'ETHUSDT')
    const body = JSON.parse((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)
    expect(body).toMatchObject({ action: 'chat', messages, personalContext: 'журнал', symbol: 'ETHUSDT' })
    expect(body.deviceKey).toMatch(/^[A-Za-z0-9_-]{32,128}$/)
  })
})
