// Upstream feeds are rate-limited (ForexFactory bans clients that poll often), so each one is fetched
// at most once per TTL and kept in tv.news_cache. A failed refresh serves the stale copy and retries later.
import { sql } from '../db.ts'

const RETRY_AFTER_FAILURE_MS = 10 * 60_000

export async function cached<T>(key: string, ttlMs: number, load: () => Promise<T | null>): Promise<T | null> {
  const [row] = await sql`select body, fetched_at from tv.news_cache where key = ${key}`
  const age = row ? Date.now() - new Date(row.fetched_at).getTime() : Number.POSITIVE_INFINITY
  if (row && age < ttlMs) return row.body as T

  let value: T | null = null
  try {
    value = await load()
  } catch (error) {
    console.warn(`news source ${key} failed`, error)
  }
  if (value !== null) {
    await sql`insert into tv.news_cache (key, body, fetched_at) values (${key}, ${sql.json(value as never)}, now())
              on conflict (key) do update set body = excluded.body, fetched_at = now()`
    return value
  }
  if (!row) return null
  // Pretend the stale copy is fresh until the retry delay passes, so a dead source is not hammered.
  const retryAt = new Date(Date.now() - ttlMs + RETRY_AFTER_FAILURE_MS)
  await sql`update tv.news_cache set fetched_at = ${retryAt} where key = ${key}`
  return row.body as T
}
