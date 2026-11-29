import { config, setConfig } from './db.ts'

const API = 'https://api.telegram.org'

function token(): string | null {
  return Deno.env.get('TELEGRAM_BOT_TOKEN') ?? null
}

export function isBotConfigured(): boolean {
  return token() !== null
}

async function call<T>(method: string, body: Record<string, unknown>): Promise<T> {
  const t = token()
  if (!t) throw new Error('TELEGRAM_BOT_TOKEN is not set')
  const res = await fetch(`${API}/bot${t}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json() as { ok: boolean; result?: T; description?: string }
  if (!data.ok) throw new Error(`Telegram ${method}: ${data.description ?? res.status}`)
  return data.result as T
}

export type LinkButton = { text: string; url: string }

export function sendMessage(chatId: number, text: string, button?: LinkButton): Promise<unknown> {
  return call('sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...(button ? { reply_markup: { inline_keyboard: [[button]] } } : {}),
  })
}

/** Escapes text for Telegram's HTML parse mode. */
export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Bot username, cached in config after the first lookup. */
export async function botUsername(): Promise<string> {
  const cached = await config('bot_username')
  if (cached) return cached
  const me = await call<{ username: string }>('getMe', {})
  await setConfig('bot_username', me.username)
  return me.username
}

/** Points the bot at our webhook once; re-registers if the URL ever changes. */
export async function ensureWebhook(): Promise<void> {
  const projectUrl = await config('project_url')
  const secret = await config('webhook_secret')
  if (!projectUrl || !secret) throw new Error('tv.config is missing project_url or webhook_secret')
  const url = `${projectUrl}/functions/v1/tv-telegram`
  if ((await config('webhook_url')) === url) return
  await call('setWebhook', { url, secret_token: secret, allowed_updates: ['message'] })
  await setConfig('webhook_url', url)
}
