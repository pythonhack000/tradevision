import { describe, expect, it, vi } from 'vitest'
import { retryAfterSeconds, runChain, type ChainDeps } from './chain.ts'
import { PROVIDERS } from './providers.ts'

const ok = (text: string) =>
  new Response(JSON.stringify({ choices: [{ message: { content: text } }] }), { status: 200 })

function deps(overrides: Partial<ChainDeps> & { keys?: string[] } = {}): ChainDeps {
  const keys = overrides.keys ?? PROVIDERS.map((p) => p.envKey)
  return {
    fetch: overrides.fetch ?? vi.fn(async () => ok('hello')),
    getEnv: (name) => (keys.includes(name) ? `key-${name}` : undefined),
    isCooling: overrides.isCooling ?? (() => false),
    cool: overrides.cool ?? vi.fn(async () => {}),
    timeoutMs: overrides.timeoutMs ?? 1000,
  }
}

const build = () => [{ role: 'user' as const, content: 'hi' }]

describe('runChain', () => {
  it('skips providers without a key and those cooling', async () => {
    const d = deps({ keys: ['CEREBRAS_API_KEY', 'GEMINI_API_KEY'], isCooling: (id) => id === 'cerebras' })
    const res = await runChain(build, d)
    expect(res.ok && res.provider).toBe('gemini_lite')
    expect(res.attempts.slice(0, 2).map((a) => a.outcome)).toEqual(['skipped', 'skipped'])
  })

  it('429 cools the provider for retry-after seconds and moves on', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response('', { status: 429, headers: { 'retry-after': '30' } }))
      .mockResolvedValueOnce(ok('second'))
    const cool = vi.fn(async () => {})
    const res = await runChain(build, deps({ fetch, cool }))
    expect(cool).toHaveBeenCalledWith('groq', 30)
    expect(res.ok && res.text).toBe('second')
    expect(res.ok && res.provider).toBe('cerebras')
  })

  it('5xx and timeout move to the next provider without cooling', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockImplementationOnce((_url: string, init: RequestInit) => new Promise((_, reject) => {
        init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
      }))
      .mockResolvedValueOnce(ok('third'))
    const cool = vi.fn(async () => {})
    const res = await runChain(build, deps({ fetch, cool, timeoutMs: 20 }))
    expect(cool).not.toHaveBeenCalled()
    expect(res.attempts.map((a) => a.outcome).slice(0, 3)).toEqual(['error', 'timeout', 'ok'])
  })

  it('200 with empty choices counts as empty and moves on', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ choices: [] }), { status: 200 }))
      .mockResolvedValueOnce(ok('real'))
    const res = await runChain(build, deps({ fetch }))
    expect(res.attempts[0].outcome).toBe('empty')
    expect(res.ok && res.text).toBe('real')
  })

  it('returns ok:false when every provider fails', async () => {
    const fetch = vi.fn(async () => new Response('', { status: 500 }))
    const res = await runChain(build, deps({ fetch }))
    expect(res.ok).toBe(false)
    expect(res.attempts).toHaveLength(PROVIDERS.length)
  })

  it('falls back to the keyless provider when no keys are set, and fails when it fails too', async () => {
    const answered = await runChain(build, deps({ keys: [] }))
    expect(answered.ok && answered.provider).toBe('kilo')
    const failed = await runChain(build, deps({ keys: [], fetch: vi.fn(async () => new Response('', { status: 500 })) }))
    expect(failed.ok).toBe(false)
  })

  it("sends Authorization Bearer and the provider's model to {baseUrl}/chat/completions", async () => {
    const fetch = vi.fn(async () => ok('x'))
    await runChain(build, deps({ fetch }))
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer key-GROQ_API_KEY')
    expect(JSON.parse(init.body as string).model).toBe('openai/gpt-oss-120b')
  })

  it('uses the model override secret when set', async () => {
    const fetch = vi.fn(async () => ok('x'))
    const d = deps({ fetch })
    const res = await runChain(build, { ...d, getEnv: (n) => (n === 'GROQ_MODEL' ? 'llama-x' : d.getEnv(n)) })
    expect(res.ok && res.model).toBe('llama-x')
  })

  it('passes each provider to the message builder', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response('', { status: 500 }))
      .mockResolvedValueOnce(ok('x'))
    const seen: string[] = []
    await runChain((p) => { seen.push(p.id); return build() }, deps({ fetch }))
    expect(seen).toEqual(['groq', 'cerebras'])
  })
})

describe('retryAfterSeconds', () => {
  it('parses integers and falls back to 60', () => {
    expect(retryAfterSeconds('5')).toBe(5)
    expect(retryAfterSeconds('abc')).toBe(60)
    expect(retryAfterSeconds(null)).toBe(60)
  })

  it('caps a month-long quota Retry-After at one hour', () => {
    expect(retryAfterSeconds('2816596')).toBe(3600)
  })
})

describe('provider extras', () => {
  it('sends the provider extra body fields and a bigger answer budget', async () => {
    const fetch = vi.fn(async () => ok('x'))
    await runChain(build, deps({ fetch, keys: ['GEMINI_API_KEY'] }))
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    const body = JSON.parse(init.body as string)
    expect(body.reasoning_effort).toBe('low')
    expect(body.max_tokens).toBe(4000)
  })

  it('does not send extras to providers without them', async () => {
    const fetch = vi.fn(async () => ok('x'))
    await runChain(build, deps({ fetch, keys: ['OPENROUTER_API_KEY'] }))
    const body = JSON.parse((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)
    expect(body.reasoning_effort).toBeUndefined()
  })
})

describe('keyless providers', () => {
  it('calls a keyless provider without a key and without an Authorization header', async () => {
    const fetch = vi.fn(async () => ok('free'))
    const res = await runChain(build, deps({ fetch, keys: [] }))
    expect(res.ok && res.provider).toBe('kilo')
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.kilo.ai/api/gateway/chat/completions')
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined()
  })

  it('tries the keyless providers in order and asks Pollinations to keep the prompt private', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(ok('last'))
    const res = await runChain(build, deps({ fetch, keys: [], isCooling: (id) => id === 'ovh' }))
    expect(res.ok && res.provider).toBe('pollinations')
    expect(res.attempts.filter((a) => a.outcome !== 'skipped').map((a) => a.provider)).toEqual(['kilo', 'kilo_particle', 'pollinations'])
    const body = JSON.parse((fetch.mock.calls[2] as unknown as [string, RequestInit])[1].body as string)
    expect(body.private).toBe(true)
  })
})

describe('hedged racing', () => {
  const hang = (_url: string, init: RequestInit) => new Promise<Response>((_, reject) => {
    init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
  })

  it('starts the next provider when the first is slow and takes whichever answers first', async () => {
    let firstSignal: AbortSignal | undefined
    const fetch = vi.fn()
      .mockImplementationOnce((url: string, init: RequestInit) => { firstSignal = init.signal ?? undefined; return hang(url, init) })
      .mockResolvedValueOnce(ok('fast'))
    const res = await runChain(build, { ...deps({ fetch, timeoutMs: 5000 }), hedgeMs: 10 })
    expect(res.ok && res.provider).toBe('cerebras')
    expect(res.ok && res.text).toBe('fast')
    expect(firstSignal?.aborted).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('does not start a second provider while the first answers within the hedge delay', async () => {
    const fetch = vi.fn(async () => ok('quick'))
    const res = await runChain(build, { ...deps({ fetch }), hedgeMs: 1000 })
    expect(res.ok && res.provider).toBe('groq')
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})

describe('preferred provider', () => {
  const hang = () => new Promise<Response>(() => {})

  it('goes first', async () => {
    const res = await runChain(build, { ...deps(), prefer: { ids: ['gemini_lite'], headStartMs: 1000 } })
    expect(res.ok && res.provider).toBe('gemini_lite')
  })

  it('gives way to the usual order when its head start runs out', async () => {
    const fetch = vi.fn().mockImplementationOnce(hang).mockResolvedValueOnce(ok('next'))
    const res = await runChain(build, { ...deps({ fetch }), prefer: { ids: ['gemini_lite'], headStartMs: 10 } })
    expect(res.ok && res.provider).toBe('groq')
  })
})
