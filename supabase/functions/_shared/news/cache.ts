// Upstream feeds are rate-limited (ForexFactory bans clients that poll often), so each one is fetched
// at most once per TTL and kept in tv.news_cache. A failed refresh serves the stale copy and retries later.
import { sql } from '../db.ts'

const RETRY_AFTER_FAILURE_MS = 10 * 60_000
/** How long one request may hold the right to refresh a feed while the others are served the old copy. */
const REFRESH_LEASE_MS = 2 * 60_000

declare const EdgeRuntime: { waitUntil: (work: Promise<unknown>) => void } | undefined

async function save(key: string, value: unknown): Promise<void> {
  await sql`insert into tv.news_cache (key, body, fetched_at) values (${key}, ${sql.json(value as never)}, now())
            on conflict (key) do update set body = excluded.body, fetched_at = now()`
}

/** Like `cached`, but an expired copy is served at once and refreshed after the answer is sent. */
export async function cachedFast<T>(key: string, ttlMs: number, load: () => Promise<T | null>): Promise<T | null> {
  const [row] = await sql`select body, fetched_at from tv.news_cache where key = ${key}`
  if (!row) return await cached(key, ttlMs, load)
  if (Date.now() - new Date(row.fetched_at).getTime() < ttlMs) return row.body as T

  const expiredBefore = new Date(Date.now() - ttlMs)
  const leaseUntil = new Date(Date.now() - ttlMs + REFRESH_LEASE_MS)
  const claimed = await sql`update tv.news_cache set fetched_at = ${leaseUntil} where key = ${key} and fetched_at <= ${expiredBefore} returning key`
  if (claimed.length) {
    // On failure the lease simply runs out and the next visitor tries again.
    const work = load()
      .then((value) => (value === null ? undefined : save(key, value)))
      .catch((error) => console.warn(`news source ${key} failed`, error))
    if (typeof EdgeRuntime === 'undefined') await work
    else EdgeRuntime.waitUntil(work)
  }
  return row.body as T
}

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
    await save(key, value)
    return value
  }
  if (!row) return null
  // Pretend the stale copy is fresh until the retry delay passes, so a dead source is not hammered.
  const retryAt = new Date(Date.now() - ttlMs + RETRY_AFTER_FAILURE_MS)
  await sql`update tv.news_cache set fetched_at = ${retryAt} where key = ${key}`
  return row.body as T
}
