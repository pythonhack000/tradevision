import { LANG, VOICE, tr } from '../utils/i18n'
import { create } from 'zustand'
import { useAlerts, type AgentAlert } from './alerts'
import { deviceKey, read, write } from './deviceKey'

/** Edge function that stores alerts server-side and links Telegram. */
const API_URL = import.meta.env.VITE_TV_API_URL ?? 'https://fzxsjayanbuteheazmxe.supabase.co/functions/v1/tv-api'
const ENABLED_STORAGE = 'tb.cloud.enabled'
const SYNC_DEBOUNCE_MS = 1500
const RESYNC_MS = 5 * 60_000
const LINK_POLL_MS = 3000
const LINK_POLL_MAX_MS = 3 * 60_000
const MAX_SYNCED = 100
const SYMBOL = /^[A-Z0-9]{3,15}$/

const ERRORS: Record<string, string> = {
  bot_not_configured: tr('Бот ещё не настроен на сервере: нужен токен в секретах Supabase.'),
  server_error: tr('Сервер алертов ответил ошибкой, попробуй позже.'),
}

async function call<T>(action: string, extra: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, deviceKey: deviceKey(), ...extra }),
  })
  const body = await res.json().catch(() => ({})) as T & { error?: string }
  if (!res.ok) throw new Error(body.error ?? `http_${res.status}`)
  return body
}

function toWire(alerts: readonly AgentAlert[]) {
  return alerts
    .filter((a) => SYMBOL.test(a.symbol) && a.targetPrice > 0)
    .slice(0, MAX_SYNCED)
    .map((a) => ({
      id: a.id, symbol: a.symbol, targetPrice: a.targetPrice, condition: a.condition, isActive: a.isActive,
      note: a.note ?? null, basePrice: a.basePrice ?? null,
    }))
}

type SyncResult = { linked: boolean; triggered: { id: string; triggeredAt: number; price: number }[] }

type CloudState = {
  isEnabled: boolean
  isLinked: boolean
  isBusy: boolean
  error: string | null
  sync: () => Promise<void>
  connect: () => Promise<void>
  disconnect: () => Promise<void>
}

function message(error: unknown): string {
  const code = error instanceof Error ? error.message : ''
  return ERRORS[code] ?? tr('Нет связи с сервером алертов.')
}

export const useCloudAlerts = create<CloudState>((set, get) => ({
  isEnabled: read(ENABLED_STORAGE) === '1',
  isLinked: false,
  isBusy: false,
  error: null,
  sync: async () => {
    if (!get().isEnabled) return
    try {
      const result = await call<SyncResult>('sync', { alerts: toWire(useAlerts.getState().alerts) })
      // Alerts the server already fired (sent to Telegram) go quiet here too, without a second ring.
      const local = useAlerts.getState().alerts
      const firedHere = result.triggered.filter((t) => local.some((a) => a.id === t.id && a.isActive)).map((t) => t.id)
      if (firedHere.length) useAlerts.getState().markTriggered(firedHere)
      set({ isLinked: result.linked, error: null })
    } catch (error) {
      console.warn('Cloud alert sync failed', error)
      set({ error: message(error) })
    }
  },
  connect: async () => {
    // Open the tab inside the click, or the popup blocker eats it after the await.
    const tab = window.open('about:blank', '_blank')
    set({ isBusy: true, error: null, isEnabled: true })
    write(ENABLED_STORAGE, '1')
    try {
      await get().sync()
      // The bot learns the language and manners from the link itself.
      const url = `${(await call<{ url: string }>('link')).url}_${LANG}_${VOICE}`
      if (tab) tab.location.href = url
      else window.location.assign(url)
      const started = Date.now()
      const poll = async () => {
        await get().sync()
        if (!get().isLinked && Date.now() - started < LINK_POLL_MAX_MS) setTimeout(() => void poll(), LINK_POLL_MS)
        else set({ isBusy: false })
      }
      setTimeout(() => void poll(), LINK_POLL_MS)
    } catch (error) {
      tab?.close()
      set({ isBusy: false, error: message(error) })
    }
  },
  disconnect: async () => {
    set({ isBusy: true })
    try {
      await call('unlink')
      write(ENABLED_STORAGE, null)
      set({ isEnabled: false, isLinked: false, isBusy: false, error: null })
    } catch (error) {
      set({ isBusy: false, error: message(error) })
    }
  },
}))

/** Keeps the server copy of the alerts in step with the browser. Returns a cleanup function. */
export function startCloudSync(): () => void {
  let timer = 0
  const schedule = () => {
    clearTimeout(timer)
    timer = window.setTimeout(() => void useCloudAlerts.getState().sync(), SYNC_DEBOUNCE_MS)
  }
  const unsubscribe = useAlerts.subscribe((s, prev) => {
    if (s.alerts !== prev.alerts) schedule()
  })
  void useCloudAlerts.getState().sync()
  const interval = window.setInterval(() => void useCloudAlerts.getState().sync(), RESYNC_MS)
  return () => {
    unsubscribe()
    clearTimeout(timer)
    clearInterval(interval)
  }
}
