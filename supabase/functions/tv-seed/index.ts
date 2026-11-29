// Loads the knowledge cards into the shared memory. Called by the owner with the admin secret.
import { config, json, safeEqual, sql } from '../_shared/db.ts'
import { embed, toVector } from '../_shared/ai/embed.ts'
import cards from '../_shared/ai/knowledge.json' with { type: 'json' }

type Card = { id: string; text: string }

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  const secret = await config('admin_secret')
  const given = req.headers.get('x-admin-secret') ?? ''
  if (!secret || !safeEqual(given, secret)) return json({ error: 'forbidden' }, 403)

  try {
    const list = cards as Card[]
    const existing = await sql`select source_id, text from tv.memories where scope = 'shared' and kind = 'knowledge'`
    const current = new Map(existing.map((r) => [r.source_id as string, r.text as string]))

    let upserted = 0
    for (const card of list) {
      if (current.get(card.id) === card.text) continue
      const vector = toVector(await embed(card.text))
      await sql`insert into tv.memories (key_hash, scope, kind, text, source_id, embedding)
                values (null, 'shared', 'knowledge', ${card.text}, ${card.id}, ${vector}::extensions.vector)
                on conflict (coalesce(key_hash, '*'), scope, source_id) where source_id is not null
                do update set text = excluded.text, embedding = excluded.embedding`
      upserted++
    }
    const ids = list.map((c) => c.id)
    const removed = await sql`delete from tv.memories
      where scope = 'shared' and kind = 'knowledge' and not (source_id = any(${ids}::text[])) returning id`
    return json({ upserted, removed: removed.length, total: list.length })
  } catch (error) {
    console.error('tv-seed failed', error)
    return json({ error: 'server_error' }, 500)
  }
})
