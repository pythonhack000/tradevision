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
import type { ClosedFacts } from '../positions/positions.ts'

/** Telegram waits on this, and the checker runs every minute: keep it short. */
const COMMENT_TIMEOUT_MS = 8_000
const GLOBAL_BUCKET = '*'

type Build = (memory: AlertMemory, includePersonal: boolean) => ChatMessage[]

async function comment(keyHash: string, query: string, build: Build): Promise<string | null> {
  try {
    const usage = await countUsage(GLOBAL_BUCKET)
    if (usage.day_count > LIMITS.globalPerDay) return null
    const vector = await embed(query)
    const [memory, cooling] = await Promise.all([recall(keyHash, vector), coolingProviders()])
    const result = await runChain(
      (provider) => build(memory, includePersonalFor(provider, Deno.env.get('AI_PERSONAL_SHARING'))),
      { fetch, getEnv: (name) => Deno.env.get(name), isCooling: (id) => cooling.has(id), cool: coolProvider, timeoutMs: COMMENT_TIMEOUT_MS },
    )
    return result.ok ? cleanComment(result.text) : null
  } catch (error) {
    console.error('Lilith Telegram comment failed', error)
    return null
  }
}

export function lilithComment(keyHash: string, alert: FiredAlertFacts): Promise<string | null> {
  return comment(keyHash, `${alert.symbol} ${alert.note ?? ''}`.trim(), (memory, personal) => alertCommentMessages(alert, memory, personal))
}

export function lilithBriefComment(keyHash: string, facts: string): Promise<string | null> {
  return comment(keyHash, `утро новости стоп ${facts.slice(0, 300)}`, (memory, personal) => briefCommentMessages(facts, memory, personal))
}

export function lilithNewsWarning(keyHash: string, facts: string): Promise<string | null> {
  return comment(keyHash, `новость волатильность стоп ${facts.slice(0, 300)}`, (memory, personal) => newsWarningMessages(facts, memory, personal))
}

export function lilithPositionComment(keyHash: string, facts: ClosedFacts): Promise<string | null> {
  const query = `${facts.symbol} ${facts.reason === 'stop' ? 'стоп убыток' : 'тейк прибыль'}${facts.gate === 'no_go' ? ' против вердикта' : ''}`
  return comment(keyHash, query, (memory, personal) => positionCommentMessages(facts, memory, personal))
}
