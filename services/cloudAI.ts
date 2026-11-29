// The site's default AI: the tv-ai edge function with its free provider chain and memory.
import { deviceKey } from '../agent/deviceKey'
import type { AIMessage, AIResponse } from './aiProviders'

const AI_URL = import.meta.env.VITE_TV_AI_URL ?? 'https://fzxsjayanbuteheazmxe.supabase.co/functions/v1/tv-ai'

type ChatAnswer = { text?: unknown; provider?: unknown; model?: unknown; fallback?: unknown; reason?: unknown }

async function post(action: string, extra: Record<string, unknown>): Promise<Response> {
  return await fetch(AI_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, deviceKey: deviceKey(), ...extra }),
  })
}

/** Calls the server AI. Null means "answer locally": fallback, limits, network or server error. */
export async function callCloud(messages: AIMessage[], personalContext: string, symbol: string | null): Promise<AIResponse | null> {
  const startedAt = Date.now()
  try {
    const res = await post('chat', { messages, personalContext, symbol })
    if (!res.ok) {
      console.warn('Cloud AI answered', res.status)
      return null
    }
    const body = await res.json() as ChatAnswer
    if (body.fallback || typeof body.text !== 'string' || !body.text) {
      if (body.reason) console.info('Cloud AI fell back to local:', body.reason)
      return null
    }
    return {
      text: body.text,
      provider: 'cloud',
      model: `${String(body.provider)}/${String(body.model)}`,
      latency: Date.now() - startedAt,
      cached: false,
    }
  } catch (error) {
    console.warn('Cloud AI unreachable', error)
    return null
  }
}

export async function postCloud<T>(action: string, extra: Record<string, unknown> = {}): Promise<T> {
  const res = await post(action, extra)
  const body = await res.json().catch(() => ({})) as T & { error?: string }
  if (!res.ok) throw new Error(body.error ?? `http_${res.status}`)
  return body
}
