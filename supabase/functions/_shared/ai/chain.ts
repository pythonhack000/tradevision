// Races the free providers in chain order; the first real answer wins. Pure: all I/O comes in through ChainDeps.
import { PROVIDERS, type ProviderId, type ProviderSpec } from './providers.ts'

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string }

export type AttemptOutcome = 'ok' | 'rate_limited' | 'error' | 'timeout' | 'empty' | 'skipped'
export type Attempt = { provider: ProviderId; outcome: AttemptOutcome }

export type ChainDeps = {
  fetch: typeof fetch
  getEnv: (name: string) => string | undefined
  isCooling: (id: ProviderId) => boolean
  cool: (id: ProviderId, seconds: number) => Promise<void>
  timeoutMs: number
  /** How long one provider gets before the next one starts in parallel. */
  hedgeMs?: number
  /** These go first, in this order, each with a longer head start: worth the wait for better writing. */
  prefer?: { ids: readonly ProviderId[]; headStartMs: number }
}

/** Lets the privacy filter build different messages per provider. */
export type BuildMessages = (provider: ProviderSpec) => ChatMessage[]

export type ChainResult =
  | { ok: true; text: string; provider: ProviderId; model: string; attempts: Attempt[] }
  | { ok: false; attempts: Attempt[] }

const DEFAULT_COOLDOWN_S = 60
/** Some providers answer 429 with a month-long Retry-After for a quota; recheck hourly instead. */
const MAX_COOLDOWN_S = 3600
/** A healthy free provider answers within a few seconds; a stuck one should not hold the reply. */
const DEFAULT_HEDGE_MS = 2000
const TEMPERATURE = 0.4
/** Thinking models spend part of this before answering. */
const MAX_TOKENS = 4000

export function retryAfterSeconds(header: string | null): number {
  const seconds = header ? Number.parseInt(header, 10) : Number.NaN
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, MAX_COOLDOWN_S) : DEFAULT_COOLDOWN_S
}

type CallResult = { outcome: Exclude<AttemptOutcome, 'skipped'>; text?: string }

async function callProvider(spec: ProviderSpec, key: string, model: string, messages: ChatMessage[], deps: ChainDeps, cancel: AbortSignal): Promise<CallResult> {
  const controller = new AbortController()
  let isTimedOut = false
  const timer = setTimeout(() => { isTimedOut = true; controller.abort() }, deps.timeoutMs)
  const onCancel = () => controller.abort()
  cancel.addEventListener('abort', onCancel)
  try {
    const res = await deps.fetch(`${spec.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify({ model, messages, temperature: TEMPERATURE, max_tokens: MAX_TOKENS, ...spec.extraBody }),
      signal: controller.signal,
    })
    if (res.status === 429) {
      const seconds = retryAfterSeconds(res.headers.get('retry-after'))
      console.warn(`ai provider ${spec.id} rate limited, cooling ${seconds}s`)
      await deps.cool(spec.id, seconds)
      return { outcome: 'rate_limited' }
    }
    if (!res.ok) {
      console.warn(`ai provider ${spec.id} answered ${res.status}`)
      return { outcome: 'error' }
    }
    const data = await res.json() as { choices?: { message?: { content?: unknown } }[] }
    const text = data.choices?.[0]?.message?.content
    if (typeof text === 'string' && text.trim()) return { outcome: 'ok', text: text.trim() }
    console.warn(`ai provider ${spec.id} returned an empty answer`)
    return { outcome: 'empty' }
  } catch (error) {
    if (isTimedOut) {
      console.warn(`ai provider ${spec.id} timed out after ${deps.timeoutMs}ms`)
      return { outcome: 'timeout' }
    }
    if (cancel.aborted) return { outcome: 'error' }
    console.warn(`ai provider ${spec.id} failed`, error)
    return { outcome: 'error' }
  } finally {
    clearTimeout(timer)
    cancel.removeEventListener('abort', onCancel)
  }
}

type Ready = { spec: ProviderSpec; key: string; model: string }

/**
 * Providers start in chain order, each one `hedgeMs` after the previous or right after it fails,
 * and the first real answer wins. The losers are aborted.
 */
export async function runChain(build: BuildMessages, deps: ChainDeps): Promise<ChainResult> {
  const outcomes = new Map<ProviderId, AttemptOutcome>()
  const ready: Ready[] = []
  for (const spec of PROVIDERS) {
    const key = deps.getEnv(spec.envKey) ?? (spec.isKeyless ? '' : undefined)
    if (key === undefined || deps.isCooling(spec.id)) outcomes.set(spec.id, 'skipped')
    else ready.push({ spec, key, model: deps.getEnv(spec.modelEnv) || spec.model })
  }
  const preferred = deps.prefer?.ids ?? []
  const rank = (id: ProviderId) => (preferred.includes(id) ? preferred.indexOf(id) : preferred.length)
  // A stable sort: only the preferred providers move, the rest keep the chain order.
  ready.sort((a, b) => rank(a.spec.id) - rank(b.spec.id))
  const attempts = (): Attempt[] =>
    PROVIDERS.filter((p) => outcomes.has(p.id)).map((p) => ({ provider: p.id, outcome: outcomes.get(p.id)! }))

  const cancel = new AbortController()
  const hedgeMs = deps.hedgeMs ?? DEFAULT_HEDGE_MS
  return await new Promise<ChainResult>((resolve) => {
    let next = 0
    let running = 0
    let isDone = false
    let hedgeTimer: ReturnType<typeof setTimeout> | undefined

    const finish = (result: ChainResult) => {
      if (isDone) return
      isDone = true
      clearTimeout(hedgeTimer)
      cancel.abort()
      resolve(result)
    }

    const launch = () => {
      if (isDone) return
      if (next >= ready.length) {
        if (running === 0) finish({ ok: false, attempts: attempts() })
        return
      }
      const { spec, key, model } = ready[next++]
      running++
      clearTimeout(hedgeTimer)
      hedgeTimer = setTimeout(launch, deps.prefer && preferred.includes(spec.id) ? deps.prefer.headStartMs : hedgeMs)
      void callProvider(spec, key, model, build(spec), deps, cancel.signal).then((result) => {
        running--
        if (isDone) return
        outcomes.set(spec.id, result.outcome)
        if (result.outcome === 'ok' && result.text) finish({ ok: true, text: result.text, provider: spec.id, model, attempts: attempts() })
        else launch()
      })
    }

    launch()
  })
}
