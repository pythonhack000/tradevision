// Asks the provider chain for Lilith's comment on a fired alert. Never throws: no comment beats no alert.
import { alertCommentMessages, cleanComment, type FiredAlertFacts } from './alertComment.ts'
import { runChain } from './chain.ts'
import { embed } from './embed.ts'
import { LIMITS } from './limits.ts'
import { coolProvider, coolingProviders, countUsage, recall } from './memoryStore.ts'
import { includePersonalFor } from './prompt.ts'

/** Telegram waits on this, and the checker runs every minute: keep it short. */
const COMMENT_TIMEOUT_MS = 8_000
const GLOBAL_BUCKET = '*'

export async function lilithComment(keyHash: string, alert: FiredAlertFacts): Promise<string | null> {
  try {
    const usage = await countUsage(GLOBAL_BUCKET)
    if (usage.day_count > LIMITS.globalPerDay) return null
    const vector = await embed(`${alert.symbol} ${alert.note ?? ''}`.trim())
    const [memory, cooling] = await Promise.all([recall(keyHash, vector), coolingProviders()])
    const result = await runChain(
      (provider) => alertCommentMessages(alert, memory, includePersonalFor(provider, Deno.env.get('AI_PERSONAL_SHARING'))),
      { fetch, getEnv: (name) => Deno.env.get(name), isCooling: (id) => cooling.has(id), cool: coolProvider, timeoutMs: COMMENT_TIMEOUT_MS },
    )
    return result.ok ? cleanComment(result.text) : null
  } catch (error) {
    console.error('Lilith alert comment failed', error)
    return null
  }
}
