import { BINANCE_API } from '../services/binance'
import { useEffect, useRef } from 'react'
import { getBinanceSymbol } from '../services/dataService'
import { findTriggered, useAlerts, type AgentAlert } from './alerts'

/** How often alerts on symbols that are not on screen get checked. */
const BACKGROUND_POLL_MS = 20_000
const TICKER_URL = `${BINANCE_API}/ticker/price`

async function fetchPrices(symbols: readonly string[]): Promise<Record<string, number>> {
  const bySource = new Map(symbols.map((s) => [getBinanceSymbol(s), s]))
  const url = `${TICKER_URL}?symbols=${encodeURIComponent(JSON.stringify([...bySource.keys()]))}`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Ticker ${res.status}`)
  const rows: unknown = await res.json()
  if (!Array.isArray(rows)) throw new Error('Ticker returned no list')
  return Object.fromEntries(
    rows.flatMap((r: { symbol?: string; price?: string }) => {
      const own = r.symbol ? bySource.get(r.symbol) : undefined
      const price = Number(r.price)
      return own && price > 0 ? [[own, price]] : []
    }),
  )
}

/**
 * Fires alerts: the open symbol on every live tick, other symbols by polling the exchange.
 * `onFire` gets the alerts that just crossed, already marked as triggered.
 */
export function useAlertWatcher(symbol: string, price: number, onFire: (fired: AgentAlert[], price: number) => void, isEnabled = true) {
  const lastPrice = useRef(new Map<string, number>())
  const fire = useRef(onFire)
  fire.current = onFire

  const check = (sym: string, now: number) => {
    const prev = lastPrice.current.get(sym) ?? 0
    lastPrice.current.set(sym, now)
    const fired = findTriggered(useAlerts.getState().alerts, sym, prev, now)
    if (fired.length === 0) return
    useAlerts.getState().markTriggered(fired.map((a) => a.id))
    fire.current(fired, now)
  }

  useEffect(() => {
    if (isEnabled && price > 0) check(symbol, price)
  }, [symbol, price, isEnabled]) // eslint-disable-line react-hooks/exhaustive-deps -- check reads refs only

  useEffect(() => {
    if (!isEnabled) return
    const poll = async () => {
      const others = [...new Set(useAlerts.getState().alerts.filter((a) => a.isActive && a.symbol !== symbol).map((a) => a.symbol))]
      if (others.length === 0) return
      try {
        const prices = await fetchPrices(others)
        Object.entries(prices).forEach(([sym, p]) => check(sym, p))
      } catch (error) {
        console.warn('Background alert check failed, will retry', error)
      }
    }
    void poll()
    const id = setInterval(() => void poll(), BACKGROUND_POLL_MS)
    return () => clearInterval(id)
  }, [symbol, isEnabled]) // eslint-disable-line react-hooks/exhaustive-deps -- check reads refs only
}
