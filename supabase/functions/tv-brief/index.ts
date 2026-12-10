// Runs at 9:00 Dushanbe from pg_cron: a morning message to every linked trader with something to
// watch: open trades against their stops, yesterday's result and today's high-impact news.
import { config, json, safeEqual, sql } from '../_shared/db.ts'
import { escapeHtml, isBotConfigured, sendMessage } from '../_shared/telegram.ts'
import { lilithBriefComment } from '../_shared/ai/alertLilith.ts'
import { fetchPrices } from '../_shared/market/prices.ts'
import { speechOf, type Lang } from '../_shared/speech.ts'
import {
  dushanbeDay, isQuietMorning, newsFor, newsLine, openLine, parseCalendar, yesterdayLine,
  type CalendarEvent, type OpenFact, type Yesterday,
} from '../_shared/brief/brief.ts'

const CALENDAR_URL = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json'
const UPSTREAM_TIMEOUT_MS = 10_000
/** Each brief costs an embedding and a model call; past this the rest go out without Lilith's lines. */
const MAX_COMMENTS_PER_RUN = 20
const DAY_MS = 24 * 3600 * 1000

async function loadCalendar(): Promise<CalendarEvent[]> {
  try {
    const res = await fetch(CALENDAR_URL, { signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) })
    return res.ok ? parseCalendar(await res.json()) : []
  } catch (error) {
    console.warn('tv-brief calendar unavailable', error)
    return []
  }
}

function briefText(label: string, open: OpenFact[], y: Yesterday, news: CalendarEvent[], comment: string | null, lang: Lang): string {
  const isEn = lang === 'en'
  const lines = [`<b>${isEn ? 'Morning' : 'Утро'}, ${escapeHtml(label)}</b>`]
  if (comment) lines.push('', `<i>${isEn ? 'Lilith' : 'Лилит'}:</i> ${escapeHtml(comment)}`)
  if (open.length) lines.push('', isEn ? 'Open:' : 'Открыто:', ...open.map((p) => `• ${escapeHtml(openLine(p, lang))}`))
  const yLine = yesterdayLine(y, lang)
  if (yLine) lines.push('', escapeHtml(yLine))
  if (news.length) lines.push('', isEn ? 'News today (Dushanbe time):' : 'Новости сегодня (по Душанбе):', ...news.map((e) => `• ${escapeHtml(newsLine(e))}`))
  return lines.join('\n')
}

Deno.serve(async (req) => {
  const secret = await config('cron_secret')
  if (!secret || !safeEqual(req.headers.get('x-cron-secret') ?? '', secret)) return json({ error: 'forbidden' }, 403)
  if (!isBotConfigured()) return json({ skipped: 'bot_not_configured' })

  try {
    const now = Date.now()
    const day = dushanbeDay(now)
    // Only devices not briefed today: a retried cron run never sends twice.
    const devices = await sql`
      select key_hash, chat_id, lang, voice from tv.devices
      where chat_id is not null and (last_brief_on is null or last_brief_on < (now() at time zone 'Asia/Dushanbe')::date)`
    if (devices.length === 0) return json({ sent: 0 })

    const calendar = await loadCalendar()
    const siteUrl = (await config('site_url')) ?? ''
    let sent = 0
    let comments = MAX_COMMENTS_PER_RUN
    for (const d of devices) {
      const keyHash = d.key_hash as string
      const speech = speechOf(d)
      const [positions, closed, alerts] = await Promise.all([
        sql`select symbol, side, entry, stop, take from tv.positions where key_hash = ${keyHash} and status = 'open'`,
        sql`select pnl, gate from tv.positions where key_hash = ${keyHash} and status = 'closed'
            and closed_at >= to_timestamp(${(day.start - DAY_MS) / 1000}) and closed_at < to_timestamp(${day.start / 1000})`,
        sql`select distinct symbol from tv.alerts where key_hash = ${keyHash} and is_active`,
      ])
      const yesterday: Yesterday = {
        trades: closed.length,
        pnl: closed.reduce((s, c) => s + Number(c.pnl), 0),
        against: closed.filter((c) => c.gate === 'no_go').length,
        againstPnl: closed.filter((c) => c.gate === 'no_go').reduce((s, c) => s + Number(c.pnl), 0),
      }
      await sql`update tv.devices set last_brief_on = (now() at time zone 'Asia/Dushanbe')::date where key_hash = ${keyHash}`
      if (isQuietMorning(positions.length, yesterday, alerts.length)) continue

      const symbols = [...new Set([...positions.map((p) => p.symbol as string), ...alerts.map((a) => a.symbol as string)])]
      const prices = positions.length ? await fetchPrices(positions.map((p) => p.symbol as string)) : new Map<string, number>()
      const open: OpenFact[] = positions.map((p) => ({
        symbol: p.symbol, side: p.side, entry: Number(p.entry), stop: Number(p.stop), take: Number(p.take), price: prices.get(p.symbol) ?? null,
      }))
      const news = newsFor(calendar, symbols, day)
      const facts = [
        open.length ? `Открытые сделки:\n${open.map((p) => openLine(p)).join('\n')}` : 'Открытых сделок нет.',
        yesterdayLine(yesterday) ?? 'Вчера сделок не было.',
        news.length ? `Важные новости сегодня по его валютам:\n${news.map(newsLine).join('\n')}` : 'Важных новостей по его валютам сегодня нет.',
        alerts.length ? `Активные алерты по: ${alerts.map((a) => a.symbol).join(', ')}.` : '',
      ].filter(Boolean).join('\n\n')
      const comment = comments-- > 0 ? await lilithBriefComment(keyHash, speech, facts) : null
      const button = siteUrl ? { text: speech.lang === 'en' ? 'Open the site' : 'Открыть сайт', url: siteUrl } : undefined
      await sendMessage(Number(d.chat_id), briefText(dushanbeDay(now, speech.lang).label, open, yesterday, news, comment, speech.lang), button)
        .then(() => { sent++ })
        .catch((error) => console.error('tv-brief send failed', error))
    }
    return json({ devices: devices.length, sent })
  } catch (error) {
    console.error('tv-brief failed', error)
    return json({ error: 'server_error' }, 500)
  }
})
