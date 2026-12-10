// Mirrors open positions to the server so the minute checker can close them at the stop or the take
// while the site is closed (and tell Telegram), and books the ones it closed.
import { tr } from '../../utils/i18n'
import { deviceKey } from '../../agent/deviceKey'
import { bookClose } from './bookClose'
import { useTrading } from './tradingStore'

const API_URL = import.meta.env.VITE_TV_API_URL ?? 'https://fzxsjayanbuteheazmxe.supabase.co/functions/v1/tv-api'
const SYNC_DEBOUNCE_MS = 1500
const RESYNC_MS = 60_000
const SYMBOL = /^[A-Z0-9]{3,15}$/

type Closed = { id: string; exitPrice: number; reason: 'take' | 'stop'; closedAt: number }

export function toWire(): Record<string, unknown>[] {
  const { positions, accounts } = useTrading.getState()
  return positions
    .filter((p) => SYMBOL.test(p.symbol) && (p.side === 'long' ? p.stop < p.entry : p.stop > p.entry))
    .map((p) => ({
      id: p.id, symbol: p.symbol, side: p.side, entry: p.entry, stop: p.stop, take: p.take, units: p.units, gate: p.gate,
      openedAt: p.openedAt, accountName: accounts.find((a) => a.id === p.accountId)?.name ?? tr('Счёт'),
    }))
}

/** Books positions the server closed; returns how many. */
export function applyServerClosures(closed: readonly Closed[]): number {
  let booked = 0
  for (const c of closed) {
    const p = useTrading.getState().positions.find((x) => x.id === c.id)
    if (!p) continue
    bookClose(p, c.exitPrice, c.reason, c.closedAt)
    booked++
  }
  return booked
}

async function sync(): Promise<void> {
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'positions.sync', deviceKey: deviceKey(), positions: toWire() }),
    })
    if (!res.ok) throw new Error(`http_${res.status}`)
    const body = await res.json() as { closed?: Closed[] }
    applyServerClosures(body.closed ?? [])
  } catch (error) {
    console.warn('Position sync failed', error)
  }
}

/** Call once at app start; returns the cleanup. */
export function startPositionSync(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const schedule = () => {
    clearTimeout(timer)
    timer = setTimeout(() => void sync(), SYNC_DEBOUNCE_MS)
  }
  const unsubscribe = useTrading.subscribe((s, prev) => {
    if (s.positions !== prev.positions) schedule()
  })
  void sync()
  const interval = setInterval(() => void sync(), RESYNC_MS)
  return () => {
    unsubscribe()
    clearTimeout(timer)
    clearInterval(interval)
  }
}
