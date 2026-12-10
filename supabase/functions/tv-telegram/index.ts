// Telegram webhook: links a chat to a browser via "/start <code>", unlinks via "/stop".
import { config, json, safeEqual, sql } from '../_shared/db.ts'
import { parseStart, type Lang } from '../_shared/speech.ts'
import { sendMessage } from '../_shared/telegram.ts'

/** What Lilith adds for people who keep her swearing. */
const WELCOME: Record<Lang, string> = {
  ru: 'Ну всё, блядь, теперь я и тут. Проспишь стоп, выебу мозг прямо в Телеге.',
  en: 'Well, fuck, now I live here too. Sleep through your stop and I will roast your ass right in Telegram.',
}

const TEXT: Record<Lang, { help: string; linked: string; expired: string; stopped: string }> = {
  ru: {
    help: 'Это бот алертов TradeBoard. Подключение: на сайте открой Лилит → «Алерты» → «Алерты в Telegram». Отключить: /stop',
    linked: 'Готово. Алерты с сайта TradeBoard будут приходить сюда, даже когда сайт закрыт.',
    expired: 'Ссылка устарела. Нажми «Подключить» на сайте ещё раз.',
    stopped: 'Отключено. Алерты сюда больше не придут.',
  },
  en: {
    help: 'This is the TradeBoard alert bot. To connect: on the site open Lilith → Alerts → Alerts in Telegram. To disconnect: /stop',
    linked: 'Done. TradeBoard alerts will come here even when the site is closed.',
    expired: 'This link has expired. Press Connect on the site again.',
    stopped: 'Disconnected. No more alerts here.',
  },
}

type Update = { message?: { chat?: { id?: number }; from?: { language_code?: string }; text?: string } }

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
    const said = TEXT[update.message?.from?.language_code?.startsWith('en') ? 'en' : 'ru']
    const start = parseStart(text)
    if (start?.code) {
      const { lang, voice } = start.speech
      const rows = await sql`
        update tv.devices set chat_id = ${chatId}, link_code = null, link_code_expires_at = null, lang = ${lang}, voice = ${voice}
        where link_code = ${start.code} and link_code_expires_at > now()
        returning key_hash`
      await sendMessage(chatId, rows.length ? [TEXT[lang].linked, ...(voice === 'savage' ? [`<i>${lang === 'en' ? 'Lilith' : 'Лилит'}:</i> ${WELCOME[lang]}`] : [])].join('\n\n') : TEXT[lang].expired)
    } else if (text === '/stop') {
      await sql`update tv.devices set chat_id = null where chat_id = ${chatId}`
      await sendMessage(chatId, said.stopped)
    } else {
      await sendMessage(chatId, said.help)
    }
  } catch (error) {
    console.error('tv-telegram failed', error)
  }
  // Always 200, or Telegram keeps retrying the same update.
  return json({ ok: true })
})
