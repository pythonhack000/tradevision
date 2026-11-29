// Browser-facing API: sync alerts, link Telegram, unlink. Auth is a random per-browser device key.
import { json, sql } from '../_shared/db.ts'
import { botUsername, ensureWebhook, isBotConfigured } from '../_shared/telegram.ts'

const ALLOWED_ORIGINS = ['https://pythonhack000.github.io', 'http://localhost:3000', 'http://127.0.0.1:3000']
const MAX_ALERTS = 100
const LINK_CODE_TTL_MIN = 15
const RECENT_TRIGGER_DAYS = 7
const DEVICE_KEY = /^[A-Za-z0-9_-]{32,128}$/
const SYMBOL = /^[A-Z0-9]{3,15}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const NOTE_MAX = 200

type AlertIn = {
  id: string; symbol: string; targetPrice: number; condition: 'above' | 'below'; isActive: boolean
  note: string | null; basePrice: number | null
}

function cors(origin: string | null): Record<string, string> {
  const allowed = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type',
    Vary: 'Origin',
  }
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function parseAlerts(raw: unknown): AlertIn[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_ALERTS) return null
  const out: AlertIn[] = []
  for (const a of raw) {
    if (!a || typeof a !== 'object') return null
    const { id, symbol, targetPrice, condition, isActive, note, basePrice } = a as Record<string, unknown>
    if (typeof id !== 'string' || !UUID.test(id)) return null
    if (typeof symbol !== 'string' || !SYMBOL.test(symbol)) return null
    if (typeof targetPrice !== 'number' || !(targetPrice > 0) || !Number.isFinite(targetPrice)) return null
    if (condition !== 'above' && condition !== 'below') return null
    if (note != null && (typeof note !== 'string' || note.length > NOTE_MAX)) return null
    if (basePrice != null && (typeof basePrice !== 'number' || !(basePrice > 0) || !Number.isFinite(basePrice))) return null
    out.push({
      id, symbol, targetPrice, condition, isActive: isActive === true,
      note: typeof note === 'string' && note.trim() ? note.trim() : null,
      basePrice: typeof basePrice === 'number' ? basePrice : null,
    })
  }
  return out
}

function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(9))
  return btoa(String.fromCharCode(...bytes)).replace(/[+/=]/g, '').slice(0, 12)
}

async function touchDevice(keyHash: string) {
  const rows = await sql`
    insert into tv.devices (key_hash) values (${keyHash})
    on conflict (key_hash) do update set last_seen_at = now()
    returning chat_id`
  return { isLinked: rows[0]?.chat_id != null }
}

async function sync(keyHash: string, alerts: AlertIn[]) {
  const { isLinked } = await touchDevice(keyHash)
  const ids = alerts.map((a) => a.id)
  await sql.begin(async (tx) => {
    // Alerts deleted in the browser disappear here too; triggered history stays.
    await tx`delete from tv.alerts where key_hash = ${keyHash} and is_active and not (id = any(${ids}::uuid[]))`
    for (const a of alerts) {
      await tx`
        insert into tv.alerts (key_hash, id, symbol, target_price, condition, is_active, note, base_price)
        values (${keyHash}, ${a.id}, ${a.symbol}, ${a.targetPrice}, ${a.condition}, ${a.isActive}, ${a.note}, ${a.basePrice})
        on conflict (key_hash, id) do update set
          symbol = excluded.symbol, target_price = excluded.target_price, condition = excluded.condition,
          note = excluded.note, base_price = excluded.base_price,
          is_active = tv.alerts.is_active and excluded.is_active`
    }
  })
  const triggered = await sql`
    select id, triggered_at, triggered_price from tv.alerts
    where key_hash = ${keyHash} and triggered_at > now() - make_interval(days => ${RECENT_TRIGGER_DAYS})`
  return {
    linked: isLinked,
    triggered: triggered.map((t) => ({ id: t.id, triggeredAt: new Date(t.triggered_at).getTime(), price: Number(t.triggered_price) })),
  }
}

async function link(keyHash: string) {
  if (!isBotConfigured()) return { status: 503, body: { error: 'bot_not_configured' } }
  await touchDevice(keyHash)
  const code = randomCode()
  await sql`
    update tv.devices set link_code = ${code}, link_code_expires_at = now() + make_interval(mins => ${LINK_CODE_TTL_MIN})
    where key_hash = ${keyHash}`
  await ensureWebhook()
  return { status: 200, body: { url: `https://t.me/${await botUsername()}?start=${code}` } }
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
  const deviceKey = body.deviceKey
  if (typeof deviceKey !== 'string' || !DEVICE_KEY.test(deviceKey)) return json({ error: 'bad_device_key' }, 400, headers)
  const keyHash = await sha256(deviceKey)

  try {
    switch (body.action) {
      case 'sync': {
        const alerts = parseAlerts(body.alerts)
        if (!alerts) return json({ error: 'bad_alerts' }, 400, headers)
        return json(await sync(keyHash, alerts), 200, headers)
      }
      case 'link': {
        const { status, body: out } = await link(keyHash)
        return json(out, status, headers)
      }
      case 'unlink':
        await sql`update tv.devices set chat_id = null, link_code = null where key_hash = ${keyHash}`
        return json({ linked: false }, 200, headers)
      default:
        return json({ error: 'unknown_action' }, 400, headers)
    }
  } catch (error) {
    console.error('tv-api failed', body.action, error)
    return json({ error: 'server_error' }, 500, headers)
  }
})
