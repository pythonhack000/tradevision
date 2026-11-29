// Loads the knowledge cards into the shared memory. The owner posts the whole knowledge.json
// (npm run knowledge) with the admin secret, repeating while `pending` > 0; cards missing from it
// are removed on the final call.
import { config, json, safeEqual, sql } from '../_shared/db.ts'
import { embed, toVector } from '../_shared/ai/embed.ts'

type Card = { id: string; text: string }

const CARD_ID = /^[a-z0-9-]{3,60}$/
const CARD_TEXT_MAX = 1000
const MAX_CARDS = 500
/** The edge worker's CPU budget fits about seven embeddings per call; stay under it. */
const EMBEDS_PER_CALL = 5

function parseCards(raw: unknown): Card[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_CARDS) return null
  const seen = new Set<string>()
  const cards: Card[] = []
  for (const item of raw) {
    const { id, text } = (item ?? {}) as Record<string, unknown>
    if (typeof id !== 'string' || !CARD_ID.test(id) || seen.has(id)) return null
    if (typeof text !== 'string' || !text.trim() || text.length > CARD_TEXT_MAX) return null
    seen.add(id)
    cards.push({ id, text })
  }
  return cards
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  const secret = await config('admin_secret')
  const given = req.headers.get('x-admin-secret') ?? ''
  if (!secret || !safeEqual(given, secret)) return json({ error: 'forbidden' }, 403)

  let cards: Card[] | null
  try {
    cards = parseCards(await req.json())
  } catch {
    cards = null
  }
  if (!cards) return json({ error: 'bad_cards' }, 400)

  try {
    const existing = await sql`select source_id, text from tv.memories where scope = 'shared' and kind = 'knowledge'`
    const current = new Map(existing.map((r) => [r.source_id as string, r.text as string]))

    const changed = cards.filter((card) => current.get(card.id) !== card.text)
    let upserted = 0
    for (const card of changed.slice(0, EMBEDS_PER_CALL)) {
      const vector = toVector(await embed(card.text))
      await sql`insert into tv.memories (key_hash, scope, kind, text, source_id, embedding)
                values (null, 'shared', 'knowledge', ${card.text}, ${card.id}, ${vector}::extensions.vector)
                on conflict (coalesce(key_hash, '*'), scope, source_id) where source_id is not null
                do update set text = excluded.text, embedding = excluded.embedding`
      upserted++
    }
    const pending = changed.length - upserted
    if (pending > 0) return json({ upserted, removed: 0, pending, total: cards.length })
    const ids = cards.map((c) => c.id)
    const removed = await sql`delete from tv.memories
      where scope = 'shared' and kind = 'knowledge' and not (source_id = any(${ids}::text[])) returning id`
    return json({ upserted, removed: removed.length, pending: 0, total: cards.length })
  } catch (error) {
    console.error('tv-seed failed', error)
    return json({ error: 'server_error' }, 500)
  }
})
