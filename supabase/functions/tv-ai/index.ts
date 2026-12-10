// Browser-facing AI: free provider chain, per-device memory and the shared knowledge base.
import { json } from '../_shared/db.ts'
import { cors, DEVICE_KEY, sha256 } from '../_shared/http.ts'
import { runChain } from '../_shared/ai/chain.ts'
import { embed } from '../_shared/ai/embed.ts'
import { LIMITS, limitVerdict, type LimitVerdict } from '../_shared/ai/limits.ts'
import { coolProvider, coolingProviders, countUsage, deleteMemory, listMemory, recall, recordReplay, replayStats, saveRemembered, syncJournal, touchDevice } from '../_shared/ai/memoryStore.ts'
import { parseReplayResult } from '../_shared/ai/replay.ts'
import { assemblePrompt, includePersonalFor } from '../_shared/ai/prompt.ts'
import { extractRemember } from '../_shared/ai/remember.ts'
import { parseChatRequest, parseJournalNotes } from '../_shared/ai/request.ts'

const PROVIDER_TIMEOUT_MS = 20_000
/** These write cleaner Russian than gpt-oss, which is faster but invents words. */
const PREFER = { ids: ['gemini', 'gemini_lite', 'kilo'], headStartMs: 7_000 } as const
const GLOBAL_BUCKET = '*'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const LIMIT_REASON: Record<Exclude<LimitVerdict, 'ok'>, string> = {
  device_minute: 'limit_device_minute',
  device_day: 'limit_device_day',
  global_day: 'limit_global',
}

async function checkLimits(keyHash: string): Promise<LimitVerdict> {
  const device = await countUsage(keyHash)
  if (device.day_count > LIMITS.perDay || device.minute_count > LIMITS.perMinute) return limitVerdict(device, { day_count: 0, minute_count: 0 })
  return limitVerdict(device, await countUsage(GLOBAL_BUCKET))
}

async function queryVector(query: string): Promise<number[] | null> {
  try {
    return await embed(query)
  } catch (error) {
    console.error('tv-ai embed failed, answering without recall', error)
    return null
  }
}

async function chat(keyHash: string, body: Record<string, unknown>) {
  const request = parseChatRequest(body)
  if (!request) return { status: 400, body: { error: 'bad_request' } }
  await touchDevice(keyHash)

  const verdict = await checkLimits(keyHash)
  if (verdict !== 'ok') return { status: 200, body: { fallback: 'local', reason: LIMIT_REASON[verdict] } }

  const [memory, cooling] = await Promise.all([recall(keyHash, await queryVector(request.query)), coolingProviders()])
  const result = await runChain(
    (provider) => assemblePrompt({ ...memory, messages: request.messages, personalContext: request.personalContext, includePersonal: includePersonalFor(provider, Deno.env.get('AI_PERSONAL_SHARING')) }),
    { fetch, getEnv: (name) => Deno.env.get(name), isCooling: (id) => cooling.has(id), cool: coolProvider, timeoutMs: PROVIDER_TIMEOUT_MS, prefer: PREFER },
  )
  if (!result.ok) {
    console.warn('tv-ai all providers failed', JSON.stringify(result.attempts))
    return { status: 200, body: { fallback: 'local', reason: 'all_failed' } }
  }

  const { text, remembered } = extractRemember(result.text)
  try {
    await saveRemembered(keyHash, remembered, request.symbol)
  } catch (error) {
    console.error('tv-ai could not save memories', error)
  }
  return { status: 200, body: { text, provider: result.provider, model: result.model, remembered } }
}

async function handle(keyHash: string, body: Record<string, unknown>) {
  switch (body.action) {
    case 'chat':
      return await chat(keyHash, body)
    case 'memory.list':
      return { status: 200, body: { items: await listMemory(keyHash) } }
    case 'memory.delete': {
      if (typeof body.id !== 'string' || !UUID.test(body.id)) return { status: 400, body: { error: 'bad_request' } }
      return { status: 200, body: { deleted: await deleteMemory(keyHash, body.id) } }
    }
    case 'journal.sync': {
      const notes = parseJournalNotes(body.notes)
      if (!notes) return { status: 400, body: { error: 'bad_request' } }
      await touchDevice(keyHash)
      return { status: 200, body: await syncJournal(keyHash, notes) }
    }
    case 'replay.record': {
      const result = parseReplayResult(body.result, Date.now() / 1000)
      if (!result) return { status: 400, body: { error: 'bad_request' } }
      await touchDevice(keyHash)
      await recordReplay(keyHash, result)
      return { status: 200, body: { ok: true } }
    }
    case 'replay.stats':
      return { status: 200, body: await replayStats(keyHash) }
    default:
      return { status: 400, body: { error: 'unknown_action' } }
  }
}

Deno.serve(async (req) => {
  const headers = cors(req.headers.get('origin'))
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, headers)

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json({ error: 'bad_json' }, 400, headers)
  }
  const deviceKey = body?.deviceKey
  if (typeof deviceKey !== 'string' || !DEVICE_KEY.test(deviceKey)) return json({ error: 'bad_device_key' }, 400, headers)

  try {
    const { status, body: out } = await handle(await sha256(deviceKey), body)
    return json(out, status, headers)
  } catch (error) {
    console.error('tv-ai failed', body.action, error)
    return json({ error: 'server_error' }, 500, headers)
  }
})
