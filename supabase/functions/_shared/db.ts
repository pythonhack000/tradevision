import postgres from 'npm:postgres@3.4.5'

/** Direct database connection: the private "tv" schema is not exposed through the Data API. */
export const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 3 })

export async function config(key: string): Promise<string | null> {
  const rows = await sql`select value from tv.config where key = ${key}`
  return rows[0]?.value ?? null
}

export async function setConfig(key: string, value: string): Promise<void> {
  await sql`insert into tv.config (key, value) values (${key}, ${value})
            on conflict (key) do update set value = excluded.value`
}

/** Constant-time comparison for shared secrets. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })
}
