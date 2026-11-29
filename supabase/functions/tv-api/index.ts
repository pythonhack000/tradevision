// Browser-facing API: sync alerts, link Telegram, unlink. Auth is a random per-browser device key.
import { json, sql } from '../_shared/db.ts'
import { cors, DEVICE_KEY, sha256 } from '../_shared/http.ts'
import { botUsername, ensureWebhook, isBotConfigured } from '../_shared/telegram.ts'
import { parsePositions, type PositionIn } from '../_shared/positions/positions.ts'

const MAX_ALERTS = 100
const LINK_CODE_TTL_MIN = 15
const RECENT_TRIGGER_DAYS = 7
const SYMBOL = /^[A-Z0-9]{3,15}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const NOTE_MAX = 200

type AlertIn = {
  id: string; symbol: string; targetPrice: number; condition: 'above' | 'below'; isActive: boolean
  note: string | null; basePrice: number | null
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

/** Closed trades the browser has not booked yet stay visible this long. */
const CLOSED_POSITIONS_DAYS = 30

async function syncPositions(keyHash: string, positions: PositionIn[]) {
  await touchDevice(keyHash)
  const ids = positions.map((p) => p.id)
  await sql.begin(async (tx) => {
    // Positions the browser closed or removed go away here too; ones the server closed stay as history.
    await tx`delete from tv.positions where key_hash = ${keyHash} and status = 'open' and not (id = any(${ids}::uuid[]))`
    for (const p of positions) {
      await tx`
        insert into tv.positions (key_hash, id, account_name, symbol, side, entry, stop, take, units, gate, opened_at)
        values (${keyHash}, ${p.id}, ${p.accountName}, ${p.symbol}, ${p.side}, ${p.entry}, ${p.stop}, ${p.take}, ${p.units}, ${p.gate}, to_timestamp(${p.openedAt / 1000}))
        on conflict (key_hash, id) do update set account_name = excluded.account_name, stop = excluded.stop, take = excluded.take
        where tv.positions.status = 'open'`
    }
  })
  const closed = await sql`
    select id, exit_price, exit_reason, closed_at from tv.positions
    where key_hash = ${keyHash} and status = 'closed' and closed_at > now() - make_interval(days => ${CLOSED_POSITIONS_DAYS})`
  return {
    closed: closed.map((c) => ({ id: c.id, exitPrice: Number(c.exit_price), reason: c.exit_reason, closedAt: new Date(c.closed_at).getTime() })),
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
      case 'positions.sync': {
        const positions = parsePositions(body.positions)
        if (!positions) return json({ error: 'bad_positions' }, 400, headers)
        return json(await syncPositions(keyHash, positions), 200, headers)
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
