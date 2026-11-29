// Tries each free provider in order until one answers. Pure: all I/O comes in through ChainDeps.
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
}

/** Lets the privacy filter build different messages per provider. */
export type BuildMessages = (provider: ProviderSpec) => ChatMessage[]

export type ChainResult =
  | { ok: true; text: string; provider: ProviderId; model: string; attempts: Attempt[] }
  | { ok: false; attempts: Attempt[] }

const DEFAULT_COOLDOWN_S = 60
const TEMPERATURE = 0.4
/** Thinking models spend part of this before answering. */
const MAX_TOKENS = 4000

export function retryAfterSeconds(header: string | null): number {
  const seconds = header ? Number.parseInt(header, 10) : Number.NaN
  return Number.isFinite(seconds) && seconds > 0 ? seconds : DEFAULT_COOLDOWN_S
}

type CallResult = { outcome: Exclude<AttemptOutcome, 'skipped'>; text?: string }

async function callProvider(spec: ProviderSpec, key: string, model: string, messages: ChatMessage[], deps: ChainDeps): Promise<CallResult> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs)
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
    if (controller.signal.aborted) {
      console.warn(`ai provider ${spec.id} timed out after ${deps.timeoutMs}ms`)
      return { outcome: 'timeout' }
    }
    console.warn(`ai provider ${spec.id} failed`, error)
    return { outcome: 'error' }
  } finally {
    clearTimeout(timer)
  }
}

export async function runChain(build: BuildMessages, deps: ChainDeps): Promise<ChainResult> {
  const attempts: Attempt[] = []
  for (const spec of PROVIDERS) {
    const key = deps.getEnv(spec.envKey) ?? (spec.isKeyless ? '' : undefined)
    if (key === undefined || deps.isCooling(spec.id)) {
      attempts.push({ provider: spec.id, outcome: 'skipped' })
      continue
    }
    const model = deps.getEnv(spec.modelEnv) || spec.model
    const result = await callProvider(spec, key, model, build(spec), deps)
    attempts.push({ provider: spec.id, outcome: result.outcome })
    if (result.outcome === 'ok' && result.text) {
      return { ok: true, text: result.text, provider: spec.id, model, attempts }
    }
  }
  return { ok: false, attempts }
}
