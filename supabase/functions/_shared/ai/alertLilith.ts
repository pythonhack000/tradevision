// Asks the provider chain for Lilith's short Telegram comments. Never throws: no comment beats no message.
import { alertCommentMessages, cleanComment, type AlertMemory, type FiredAlertFacts } from './alertComment.ts'
import { positionCommentMessages } from './positionComment.ts'
import { briefCommentMessages, newsWarningMessages } from './briefComment.ts'
import type { ChatMessage } from './chain.ts'
import { runChain } from './chain.ts'
import { embed } from './embed.ts'
import { LIMITS } from './limits.ts'
import { coolProvider, coolingProviders, countUsage, recall } from './memoryStore.ts'
import { includePersonalFor } from './prompt.ts'
import { speechRules, type Speech } from '../speech.ts'
import type { ClosedFacts } from '../positions/positions.ts'

/** Telegram waits on this, and the checker runs every minute: keep it short. */
const COMMENT_TIMEOUT_MS = 8_000
const GLOBAL_BUCKET = '*'

type Build = (memory: AlertMemory, includePersonal: boolean) => ChatMessage[]

function withSpeech(messages: ChatMessage[], speech: Speech): ChatMessage[] {
  const rules = speechRules(speech)
  return rules ? messages.map((m) => (m.role === 'system' ? { ...m, content: `${m.content}\n\n${rules}` } : m)) : messages
}

async function comment(keyHash: string, speech: Speech, query: string, build: Build): Promise<string | null> {
  try {
    const usage = await countUsage(GLOBAL_BUCKET)
    if (usage.day_count > LIMITS.globalPerDay) return null
    const vector = await embed(query)
    const [memory, cooling] = await Promise.all([recall(keyHash, vector), coolingProviders()])
    const result = await runChain(
      (provider) => withSpeech(build(memory, includePersonalFor(provider, Deno.env.get('AI_PERSONAL_SHARING'))), speech),
      { fetch, getEnv: (name) => Deno.env.get(name), isCooling: (id) => cooling.has(id), cool: coolProvider, timeoutMs: COMMENT_TIMEOUT_MS },
    )
    return result.ok ? cleanComment(result.text) : null
  } catch (error) {
    console.error('Lilith Telegram comment failed', error)
    return null
  }
}

export function lilithComment(keyHash: string, speech: Speech, alert: FiredAlertFacts): Promise<string | null> {
  return comment(keyHash, speech, `${alert.symbol} ${alert.note ?? ''}`.trim(), (memory, personal) => alertCommentMessages(alert, memory, personal))
}

export function lilithBriefComment(keyHash: string, speech: Speech, facts: string): Promise<string | null> {
  return comment(keyHash, speech, `утро новости стоп ${facts.slice(0, 300)}`, (memory, personal) => briefCommentMessages(facts, memory, personal))
}

export function lilithNewsWarning(keyHash: string, speech: Speech, facts: string): Promise<string | null> {
  return comment(keyHash, speech, `новость волатильность стоп ${facts.slice(0, 300)}`, (memory, personal) => newsWarningMessages(facts, memory, personal))
}

export function lilithPositionComment(keyHash: string, speech: Speech, facts: ClosedFacts): Promise<string | null> {
  const query = `${facts.symbol} ${facts.reason === 'stop' ? 'стоп убыток' : 'тейк прибыль'}${facts.gate === 'no_go' ? ' против вердикта' : ''}`
  return comment(keyHash, speech, query, (memory, personal) => positionCommentMessages(facts, memory, personal))
}
