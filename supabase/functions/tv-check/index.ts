// Runs every minute from pg_cron: compares exchange prices with active alerts and messages Telegram.
import { config, json, safeEqual, sql } from '../_shared/db.ts'
import { ensureWebhook, escapeHtml, isBotConfigured, sendMessage } from '../_shared/telegram.ts'
import { lilithComment } from '../_shared/ai/alertLilith.ts'

/** Public market-data mirror of Binance; no API key, fewer regional blocks than the main host. */
const TICKER_URL = 'https://data-api.binance.vision/api/v3/ticker/price'
/** Each comment costs an embedding and a model call; the rest of a burst goes out plain. */
const MAX_COMMENTS_PER_RUN = 3

function exchangeSymbol(symbol: string): string {
  if (symbol.endsWith('USDT')) return symbol
  if (symbol.endsWith('USD')) return `${symbol.slice(0, -3)}USDT`
  return `${symbol}USDT`
}

async function fetchPrices(symbols: string[]): Promise<Map<string, number>> {
  const bySource = new Map(symbols.map((s) => [exchangeSymbol(s), s]))
  const out = new Map<string, number>()
  // One bad symbol fails a batch request, so fall back to one request per symbol.
  const res = await fetch(`${TICKER_URL}?symbols=${encodeURIComponent(JSON.stringify([...bySource.keys()]))}`)
  if (res.ok) {
    for (const r of await res.json() as { symbol: string; price: string }[]) {
      const own = bySource.get(r.symbol)
      if (own && Number(r.price) > 0) out.set(own, Number(r.price))
    }
    return out
  }
  await Promise.all([...bySource].map(async ([source, own]) => {
    const one = await fetch(`${TICKER_URL}?symbol=${source}`)
    if (!one.ok) return
    const { price } = await one.json() as { price: string }
    if (Number(price) > 0) out.set(own, Number(price))
  }))
  return out
}

function fmt(n: number): string {
  return n.toLocaleString('ru-RU', { maximumFractionDigits: n >= 1000 ? 0 : n >= 1 ? 2 : 6 })
}

function pct(from: number, to: number): string {
  const p = ((to - from) / from) * 100
  return `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p).toFixed(1)}%`
}

type FiredAlert = { symbol: string; condition: string; target: number; now: number; note: string | null; base: number | null; comment: string | null }

/** Telegram text: what broke, where the price is, how far it ran since the alert was set, and why it was set. */
function alertMessage(a: FiredAlert): string {
  const arrow = a.condition === 'above' ? 'пробил вверх' : 'пробил вниз'
  const lines = [
    `<b>${escapeHtml(a.symbol)} ${arrow} ${fmt(a.target)}</b>`,
    `Сейчас ${fmt(a.now)}${a.base ? `, ${pct(a.base, a.now)} с момента постановки` : ''}`,
  ]
  if (a.note) lines.push('', `Ты ставил его так: ${escapeHtml(a.note)}`)
  if (a.comment) lines.push('', `<i>Лилит:</i> ${escapeHtml(a.comment)}`)
  return lines.join('\n')
}

Deno.serve(async (req) => {
  const secret = await config('cron_secret')
  if (!secret || !safeEqual(req.headers.get('x-cron-secret') ?? '', secret)) return json({ error: 'forbidden' }, 403)
  if (!isBotConfigured()) return json({ skipped: 'bot_not_configured' })

  try {
    await ensureWebhook()
    const alerts = await sql`
      select a.key_hash, a.id, a.symbol, a.target_price, a.condition, a.note, a.base_price, d.chat_id
      from tv.alerts a join tv.devices d using (key_hash)
      where a.is_active and d.chat_id is not null`
    if (alerts.length === 0) return json({ checked: 0 })

    const symbols = [...new Set(alerts.map((a) => a.symbol as string))]
    const prices = await fetchPrices(symbols)
    const previous = new Map(
      (await sql`select symbol, price from tv.prices where symbol = any(${symbols})`).map((r) => [r.symbol as string, Number(r.price)]),
    )

    const siteUrl = (await config('site_url')) ?? ''
    let fired = 0
    for (const a of alerts) {
      const now = prices.get(a.symbol)
      if (!now) continue
      const prev = previous.get(a.symbol) ?? now
      const target = Number(a.target_price)
      const isHit = a.condition === 'above' ? Math.max(prev, now) >= target : Math.min(prev, now) <= target
      if (!isHit) continue
      // Mark first so a slow Telegram call never sends the same alert twice.
      const marked = await sql`
        update tv.alerts set is_active = false, triggered_at = now(), triggered_price = ${now}
        where key_hash = ${a.key_hash} and id = ${a.id} and is_active returning id`
      if (marked.length === 0) continue
      fired++
      const facts = {
        symbol: a.symbol, condition: a.condition, target, now,
        note: a.note ?? null, base: a.base_price == null ? null : Number(a.base_price),
      }
      const comment = fired <= MAX_COMMENTS_PER_RUN ? await lilithComment(a.key_hash, facts) : null
      const text = alertMessage({ ...facts, comment })
      const button = siteUrl ? { text: 'Открыть график', url: `${siteUrl}?s=${encodeURIComponent(a.symbol)}` } : undefined
      await sendMessage(Number(a.chat_id), text, button).catch((error) => console.error('Telegram send failed', error))
    }

    for (const [symbol, price] of prices) {
      await sql`insert into tv.prices (symbol, price) values (${symbol}, ${price})
                on conflict (symbol) do update set price = excluded.price, updated_at = now()`
    }
    return json({ checked: alerts.length, fired })
  } catch (error) {
    console.error('tv-check failed', error)
    return json({ error: 'server_error' }, 500)
  }
})
