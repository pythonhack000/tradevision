// Database access for the AI brain. Every personal query is scoped by the device key hash.
import { sql } from '../db.ts'
import { embed, toVector } from './embed.ts'
import type { JournalNoteIn } from './request.ts'
import type { MemoryRow } from './prompt.ts'
import type { Remembered } from './remember.ts'
import type { ProviderId } from './providers.ts'
import type { UsageRow } from './limits.ts'
import type { ReplayResult, ScoreRow } from './replay.ts'

const SIMILAR_PERSONAL = 8
const RECENT_PERSONAL = 5
const SIMILAR_KNOWLEDGE = 5
const LIST_LIMIT = 200
/** The edge worker's CPU budget fits about seven embeddings per call; stay under it. */
const NEW_NOTES_PER_SYNC = 5
const STYLE_SOURCE = 'style'

export async function touchDevice(keyHash: string): Promise<void> {
  await sql`insert into tv.devices (key_hash) values (${keyHash})
            on conflict (key_hash) do update set last_seen_at = now()`
}

/** Counts this request in the bucket and returns the totals including it. */
export async function countUsage(bucket: string): Promise<UsageRow> {
  const rows = await sql`
    insert into tv.ai_usage (bucket, day, day_count, minute_start, minute_count)
    values (${bucket}, current_date, 1, now(), 1)
    on conflict (bucket, day) do update set
      day_count = tv.ai_usage.day_count + 1,
      minute_count = case when tv.ai_usage.minute_start > now() - interval '1 minute'
                          then tv.ai_usage.minute_count + 1 else 1 end,
      minute_start = case when tv.ai_usage.minute_start > now() - interval '1 minute'
                          then tv.ai_usage.minute_start else now() end
    returning day_count, minute_count`
  return { day_count: Number(rows[0].day_count), minute_count: Number(rows[0].minute_count) }
}

export async function coolingProviders(): Promise<Set<ProviderId>> {
  const rows = await sql`select provider from tv.ai_provider_state where cooled_until > now()`
  return new Set(rows.map((r) => r.provider as ProviderId))
}

export async function coolProvider(id: ProviderId, seconds: number): Promise<void> {
  await sql`insert into tv.ai_provider_state (provider, cooled_until)
            values (${id}, now() + make_interval(secs => ${seconds}))
            on conflict (provider) do update set cooled_until = excluded.cooled_until`
}

export type Recall = { personal: MemoryRow[]; style: string | null; knowledge: MemoryRow[] }

export async function recall(keyHash: string, query: number[] | null): Promise<Recall> {
  const vector = query ? toVector(query) : null
  const [similar, recent, style, knowledge] = await Promise.all([
    vector
      ? sql`select kind, text, symbol from tv.memories
            where key_hash = ${keyHash} and scope = 'personal' and kind <> 'style'
            order by embedding operator(extensions.<=>) ${vector}::extensions.vector limit ${SIMILAR_PERSONAL}`
      : Promise.resolve([]),
    sql`select kind, text, symbol from tv.memories
        where key_hash = ${keyHash} and scope = 'personal' and kind <> 'style'
        order by created_at desc limit ${RECENT_PERSONAL}`,
    sql`select text from tv.memories where key_hash = ${keyHash} and scope = 'personal' and kind = 'style' limit 1`,
    vector
      ? sql`select kind, text, symbol from tv.memories where scope = 'shared'
            order by embedding operator(extensions.<=>) ${vector}::extensions.vector limit ${SIMILAR_KNOWLEDGE}`
      : Promise.resolve([]),
  ])
  const seen = new Set<string>()
  const personal = [...similar, ...recent]
    .filter((r) => !seen.has(r.text) && seen.add(r.text))
    .map((r) => ({ kind: r.kind, text: r.text, symbol: r.symbol }) as MemoryRow)
  return {
    personal,
    style: style[0]?.text ?? null,
    knowledge: knowledge.map((r) => ({ kind: r.kind, text: r.text, symbol: r.symbol }) as MemoryRow),
  }
}

export async function saveRemembered(keyHash: string, items: Remembered[], symbol: string | null): Promise<void> {
  for (const item of items) {
    const vector = toVector(await embed(item.text))
    if (item.kind === 'style') {
      await sql`insert into tv.memories (key_hash, scope, kind, text, source_id, embedding)
                values (${keyHash}, 'personal', 'style', ${item.text}, ${STYLE_SOURCE}, ${vector}::extensions.vector)
                on conflict (coalesce(key_hash, '*'), scope, source_id) where source_id is not null
                do update set text = excluded.text, embedding = excluded.embedding, created_at = now()`
    } else {
      await sql`insert into tv.memories (key_hash, scope, kind, text, symbol, embedding)
                values (${keyHash}, 'personal', ${item.kind}, ${item.text}, ${symbol}, ${vector}::extensions.vector)`
    }
  }
}

export async function listMemory(keyHash: string) {
  return await sql`select id, kind, text, symbol, created_at from tv.memories
                   where key_hash = ${keyHash} and scope = 'personal'
                   order by created_at desc limit ${LIST_LIMIT}`
}

export async function deleteMemory(keyHash: string, id: string): Promise<boolean> {
  const rows = await sql`delete from tv.memories where key_hash = ${keyHash} and scope = 'personal' and id = ${id} returning id`
  return rows.length > 0
}

/** Mirrors the journal: new notes are embedded (a batch per call), removed notes are deleted. */
export async function syncJournal(keyHash: string, notes: JournalNoteIn[]) {
  const ids = notes.map((n) => n.id)
  const removed = await sql`delete from tv.memories
    where key_hash = ${keyHash} and scope = 'personal' and kind = 'note' and not (source_id = any(${ids}::text[]))
    returning id`
  const existing = await sql`select source_id from tv.memories where key_hash = ${keyHash} and scope = 'personal' and kind = 'note'`
  const have = new Set(existing.map((r) => r.source_id as string))
  const fresh = notes.filter((n) => !have.has(n.id))
  const batch = fresh.slice(0, NEW_NOTES_PER_SYNC)
  for (const note of batch) {
    const vector = toVector(await embed(note.text))
    await sql`insert into tv.memories (key_hash, scope, kind, text, symbol, source_id, embedding)
              values (${keyHash}, 'personal', 'note', ${note.text}, ${note.symbol}, ${note.id}, ${vector}::extensions.vector)
              on conflict (coalesce(key_hash, '*'), scope, source_id) where source_id is not null do nothing`
  }
  return { added: batch.length, removed: removed.length, pending: fresh.length - batch.length }
}

/** Saves a finished replay round once; the same round reported twice is ignored. */
export async function recordReplay(keyHash: string, r: ReplayResult): Promise<void> {
  await sql`insert into tv.replay_results (key_hash, who, symbol, timeframe, cut_time, status)
            values (${keyHash}, ${r.who}, ${r.symbol}, ${r.timeframe}, ${r.cutTime}, ${r.status})
            on conflict (key_hash, who, symbol, timeframe, cut_time) do nothing`
}

/** Hit counts per who and timeframe: this device's own, and Lilith's across everyone. */
export async function replayStats(keyHash: string): Promise<{ mine: ScoreRow[]; lilithAll: ScoreRow[] }> {
  const [mine, lilithAll] = await Promise.all([
    sql`select who, timeframe, count(*) filter (where status = 'hit')::int as hits, count(*)::int as total
        from tv.replay_results where key_hash = ${keyHash} group by who, timeframe`,
    sql`select 'lilith' as who, timeframe, count(*) filter (where status = 'hit')::int as hits, count(*)::int as total
        from tv.replay_results where who = 'lilith' group by timeframe`,
  ])
  const rows = (list: typeof mine) => list.map((r) => ({ who: r.who, timeframe: r.timeframe, hits: Number(r.hits), total: Number(r.total) }) as ScoreRow)
  return { mine: rows(mine), lilithAll: rows(lilithAll) }
}
