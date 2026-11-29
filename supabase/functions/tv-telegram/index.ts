// Telegram webhook: links a chat to a browser via "/start <code>", unlinks via "/stop".
import { config, json, safeEqual, sql } from '../_shared/db.ts'
import { sendMessage } from '../_shared/telegram.ts'

const HELP = 'Это бот алертов TRADEBOARD. Подключение: на сайте открой «Журнал» → «Алерты в Telegram». Отключить: /stop'

type Update = { message?: { chat?: { id?: number }; text?: string } }

Deno.serve(async (req) => {
  const secret = await config('webhook_secret')
  const given = req.headers.get('x-telegram-bot-api-secret-token') ?? ''
  if (!secret || !safeEqual(given, secret)) return json({ error: 'forbidden' }, 403)

  let update: Update
  try {
    update = await req.json()
  } catch {
    return json({ ok: true })
  }
  const chatId = update.message?.chat?.id
  const text = update.message?.text?.trim() ?? ''
  if (typeof chatId !== 'number') return json({ ok: true })

  try {
    const start = text.match(/^\/start(?:\s+([A-Za-z0-9]{6,32}))?$/)
    if (start?.[1]) {
      const rows = await sql`
        update tv.devices set chat_id = ${chatId}, link_code = null, link_code_expires_at = null
        where link_code = ${start[1]} and link_code_expires_at > now()
        returning key_hash`
      await sendMessage(chatId, rows.length
        ? 'Готово. Алерты с сайта TRADEBOARD будут приходить сюда, даже когда сайт закрыт.'
        : 'Ссылка устарела. Нажми «Подключить Telegram» на сайте ещё раз.')
    } else if (text === '/stop') {
      await sql`update tv.devices set chat_id = null where chat_id = ${chatId}`
      await sendMessage(chatId, 'Отключено. Алерты сюда больше не придут.')
    } else {
      await sendMessage(chatId, HELP)
    }
  } catch (error) {
    console.error('tv-telegram failed', error)
  }
  // Always 200, or Telegram keeps retrying the same update.
  return json({ ok: true })
})
