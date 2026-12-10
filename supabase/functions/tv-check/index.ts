// Runs every minute from pg_cron: compares live prices with active alerts and open positions,
// closes positions at the stop or the take, and messages Telegram.
import { config, json, safeEqual, sql } from '../_shared/db.ts'
import { ensureWebhook, escapeHtml, isBotConfigured, sendMessage } from '../_shared/telegram.ts'
import { lilithComment, lilithNewsWarning, lilithPositionComment } from '../_shared/ai/alertLilith.ts'
import { fetchPrices } from '../_shared/market/prices.ts'
import { getCalendar } from '../_shared/news/sources.ts'
import { affectedBy, eventKey, eventsToWarn, warningHeadline, warningLine, type WarnPosition } from '../_shared/news/warnings.ts'
import { fmt, speechOf, type Lang, type Speech } from '../_shared/speech.ts'
import { closedDetails, closedHeadline, positionHit, positionPnl, type ClosedFacts } from '../_shared/positions/positions.ts'

/** Each comment costs an embedding and a model call; the rest of a burst goes out plain. */
const MAX_COMMENTS_PER_RUN = 3
const AGAINST_WINDOW_DAYS = 7

function pct(from: number, to: number): string {
  const p = ((to - from) / from) * 100
  return `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p).toFixed(1)}%`
}

const said = (comment: string, lang: Lang) => `<i>${lang === 'en' ? 'Lilith' : 'Лилит'}:</i> ${escapeHtml(comment)}`

type FiredAlert = { symbol: string; condition: string; target: number; now: number; note: string | null; base: number | null; comment: string | null }

/** Telegram text: what broke, where the price is, how far it ran since the alert was set, and why it was set. */
function alertMessage(a: FiredAlert, lang: Lang): string {
  const isEn = lang === 'en'
  const arrow = a.condition === 'above' ? (isEn ? 'broke above' : 'пробил вверх') : (isEn ? 'broke below' : 'пробил вниз')
  const lines = [
    `<b>${escapeHtml(a.symbol)} ${arrow} ${fmt(a.target, lang)}</b>`,
    `${isEn ? 'Now' : 'Сейчас'} ${fmt(a.now, lang)}${a.base ? `, ${pct(a.base, a.now)} ${isEn ? 'since you set it' : 'с момента постановки'}` : ''}`,
  ]
  if (a.note) lines.push('', `${isEn ? 'Your reason' : 'Ты ставил его так'}: ${escapeHtml(a.note)}`)
  if (a.comment) lines.push('', said(a.comment, lang))
  return lines.join('\n')
}

function positionMessage(f: ClosedFacts, comment: string | null, lang: Lang): string {
  const lines = [`<b>${escapeHtml(closedHeadline(f, lang))}</b>`, escapeHtml(closedDetails(f, lang))]
  if (comment) lines.push('', said(comment, lang))
  return lines.join('\n')
}

type Budget = { comments: number }
type Context = { prices: Map<string, number>; previous: Map<string, { price: number; at: number }>; siteUrl: string; canMessage: boolean; budget: Budget }

const chartButton = (siteUrl: string, symbol: string, lang: Lang) => (siteUrl ? { text: lang === 'en' ? 'Open chart' : 'Открыть график', url: `${siteUrl}?s=${encodeURIComponent(symbol)}` } : undefined)

async function checkAlerts(ctx: Context): Promise<number> {
  const alerts = await sql`
    select a.key_hash, a.id, a.symbol, a.target_price, a.condition, a.note, a.base_price, d.chat_id, d.lang, d.voice
    from tv.alerts a join tv.devices d using (key_hash)
    where a.is_active and d.chat_id is not null`
  let fired = 0
  for (const a of alerts) {
    const now = ctx.prices.get(a.symbol)
    if (!now) continue
    const prev = ctx.previous.get(a.symbol)?.price ?? now
    const target = Number(a.target_price)
    const isHit = a.condition === 'above' ? Math.max(prev, now) >= target : Math.min(prev, now) <= target
    if (!isHit) continue
    // Mark first so a slow Telegram call never sends the same alert twice.
    const marked = await sql`
      update tv.alerts set is_active = false, triggered_at = now(), triggered_price = ${now}
      where key_hash = ${a.key_hash} and id = ${a.id} and is_active returning id`
    if (marked.length === 0) continue
    fired++
    const speech = speechOf(a)
    const facts = { symbol: a.symbol, condition: a.condition, target, now, note: a.note ?? null, base: a.base_price == null ? null : Number(a.base_price) }
    const comment = ctx.budget.comments-- > 0 ? await lilithComment(a.key_hash, speech, facts) : null
    await sendMessage(Number(a.chat_id), alertMessage({ ...facts, comment }, speech.lang), chartButton(ctx.siteUrl, a.symbol, speech.lang))
      .catch((error) => console.error('Telegram send failed', error))
  }
  return fired
}

/** Closes open positions whose stop or take was touched since the last reading; tells linked users. */
async function checkPositions(ctx: Context): Promise<number> {
  const open = await sql`
    select p.key_hash, p.id, p.account_name, p.symbol, p.side, p.entry, p.stop, p.take, p.units, p.gate, p.opened_at, d.chat_id, d.lang, d.voice
    from tv.positions p join tv.devices d using (key_hash) where p.status = 'open'`
  let closed = 0
  for (const p of open) {
    const now = ctx.prices.get(p.symbol)
    if (!now) continue
    // The previous reading only counts if it was taken after the position opened.
    const prevRow = ctx.previous.get(p.symbol)
    const prev = prevRow && prevRow.at >= new Date(p.opened_at).getTime() ? prevRow.price : now
    const position = { side: p.side as 'long' | 'short', entry: Number(p.entry), stop: Number(p.stop), take: Number(p.take), units: Number(p.units) }
    const hit = positionHit(position, prev, now)
    if (!hit) continue
    const pnl = positionPnl(position, hit.price)
    const marked = await sql`
      update tv.positions set status = 'closed', exit_price = ${hit.price}, exit_reason = ${hit.reason}, pnl = ${pnl}, closed_at = now()
      where key_hash = ${p.key_hash} and id = ${p.id} and status = 'open' returning id`
    if (marked.length === 0) continue
    closed++
    if (!ctx.canMessage || p.chat_id == null) continue
    const [week] = await sql`
      select count(*)::int as count, coalesce(sum(pnl), 0)::float as pnl from tv.positions
      where key_hash = ${p.key_hash} and gate = 'no_go' and status = 'closed' and closed_at > now() - make_interval(days => ${AGAINST_WINDOW_DAYS})`
    const facts: ClosedFacts = {
      symbol: p.symbol, side: position.side, accountName: p.account_name, entry: position.entry, exit: hit.price,
      reason: hit.reason, pnl, gate: p.gate, againstWeek: { count: Number(week.count), pnl: Math.round(Number(week.pnl) * 100) / 100 },
    }
    const speech = speechOf(p)
    const comment = ctx.budget.comments-- > 0 ? await lilithPositionComment(p.key_hash, speech, facts) : null
    await sendMessage(Number(p.chat_id), positionMessage(facts, comment, speech.lang), chartButton(ctx.siteUrl, p.symbol, speech.lang))
      .catch((error) => console.error('Telegram send failed', error))
  }
  return closed
}

type WarnRow = WarnPosition & { keyHash: string; chatId: number; speech: Speech }

/** A heads-up 15 minutes before high-impact news that moves an open trade, once per event per user. */
async function checkNewsWarnings(ctx: Context): Promise<number> {
  if (!ctx.canMessage) return 0
  const rows = await sql`
    select p.key_hash, p.symbol, p.side, p.entry, p.stop, d.chat_id, d.lang, d.voice
    from tv.positions p join tv.devices d using (key_hash) where p.status = 'open' and d.chat_id is not null`
  if (rows.length === 0) return 0
  const now = Date.now()
  const events = eventsToWarn(await getCalendar(), now)
  if (events.length === 0) return 0

  const byDevice = new Map<string, WarnRow[]>()
  for (const r of rows) {
    const row: WarnRow = {
      keyHash: r.key_hash, chatId: Number(r.chat_id), speech: speechOf(r), symbol: r.symbol, side: r.side,
      entry: Number(r.entry), stop: Number(r.stop), price: ctx.prices.get(r.symbol) ?? null,
    }
    byDevice.set(row.keyHash, [...(byDevice.get(row.keyHash) ?? []), row])
  }
  let sent = 0
  for (const [keyHash, positions] of byDevice) {
    for (const event of events) {
      const hit = affectedBy(event, positions)
      if (hit.length === 0) continue
      const marked = await sql`insert into tv.news_warnings (key_hash, event_key) values (${keyHash}, ${eventKey(event)})
                               on conflict do nothing returning event_key`
      if (marked.length === 0) continue
      const { speech } = hit[0]
      const { lang } = speech
      const headline = warningHeadline(event, now, lang)
      const lines = hit.map((p) => warningLine(p, lang))
      const forecast = [event.forecast ? `${lang === 'en' ? 'forecast' : 'прогноз'} ${event.forecast}` : '', event.previous ? `${lang === 'en' ? 'previous' : 'прошлое'} ${event.previous}` : ''].filter(Boolean).join(', ')
      const facts = [headline + (forecast ? ` (${forecast})` : ''), 'Его открытые сделки:', ...lines].join('\n')
      const comment = ctx.budget.comments-- > 0 ? await lilithNewsWarning(keyHash, speech, facts) : null
      const text = [`<b>${escapeHtml(headline)}</b>`, ...(forecast ? [escapeHtml(forecast)] : []), '', ...lines.map((l) => `• ${escapeHtml(l)}`),
        ...(comment ? ['', said(comment, lang)] : [])].join('\n')
      await sendMessage(hit[0].chatId, text, chartButton(ctx.siteUrl, hit[0].symbol, lang))
        .then(() => { sent++ })
        .catch((error) => console.error('Telegram send failed', error))
    }
  }
  return sent
}

Deno.serve(async (req) => {
  const secret = await config('cron_secret')
  if (!secret || !safeEqual(req.headers.get('x-cron-secret') ?? '', secret)) return json({ error: 'forbidden' }, 403)

  try {
    const canMessage = isBotConfigured()
    if (canMessage) await ensureWebhook()
    const symbols = (await sql`
      select distinct a.symbol from tv.alerts a join tv.devices d using (key_hash) where a.is_active and d.chat_id is not null
      union select distinct symbol from tv.positions where status = 'open'`).map((r) => r.symbol as string)
    if (symbols.length === 0) return json({ checked: 0 })

    const prices = await fetchPrices(symbols)
    const previous = new Map(
      (await sql`select symbol, price, updated_at from tv.prices where symbol = any(${symbols})`)
        .map((r) => [r.symbol as string, { price: Number(r.price), at: new Date(r.updated_at).getTime() }]),
    )
    const ctx: Context = { prices, previous, siteUrl: (await config('site_url')) ?? '', canMessage, budget: { comments: MAX_COMMENTS_PER_RUN } }

    const fired = canMessage ? await checkAlerts(ctx) : 0
    const closed = await checkPositions(ctx)
    const warned = await checkNewsWarnings(ctx).catch((error) => { console.error('news warnings failed', error); return 0 })

    for (const [symbol, price] of prices) {
      await sql`insert into tv.prices (symbol, price) values (${symbol}, ${price})
                on conflict (symbol) do update set price = excluded.price, updated_at = now()`
    }
    return json({ symbols: symbols.length, fired, closed, warned })
  } catch (error) {
    console.error('tv-check failed', error)
    return json({ error: 'server_error' }, 500)
  }
})
