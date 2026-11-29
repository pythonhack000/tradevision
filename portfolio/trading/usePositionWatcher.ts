// Watches open positions and closes them at the stop or the take, booking the result and a journal note.
import { useEffect } from 'react'
import { fetchHistoricalData, getSecondsInTimeframe } from '../../services/dataService'
import { useJournal } from '../../agent/journal'
import { sfx } from '../sound/sfx'
import type { Timeframe } from '../../types'
import { checkExit, pnlAt } from './positions'
import { useTrading } from './tradingStore'

/** Prices are checked this often while the site is open. */
const WATCH_MS = 30_000
/** 1000 one-minute candles cover ~16 hours; older positions are checked on hourly candles. */
const MINUTE_HISTORY_MS = 15 * 3600 * 1000

async function checkSymbol(symbol: string): Promise<void> {
  const open = useTrading.getState().positions.filter((p) => p.symbol === symbol)
  if (!open.length) return
  const oldest = Math.min(...open.map((p) => p.openedAt))
  const timeframe: Timeframe = Date.now() - oldest < MINUTE_HISTORY_MS ? '1m' : '1H'
  const { data, source } = await fetchHistoricalData(symbol, timeframe)
  // Generated demo candles must never close a real position.
  if (source !== 'live') return
  const barSeconds = getSecondsInTimeframe(timeframe)
  for (const p of open) {
    const exit = checkExit(p, data, barSeconds)
    if (!exit) continue
    useTrading.getState().closePosition(p.id, exit.price, exit.reason, exit.at)
    const pnl = pnlAt(p, exit.price)
    const how = exit.reason === 'take' ? 'тейку' : 'стопу'
    const against = p.gate === 'no_go' ? ' Вход был против вердикта Лилит.' : ''
    useJournal.getState().add({
      symbol, timeframe, price: exit.price, source: 'user',
      text: `Сделка ${p.side === 'long' ? 'лонг' : 'шорт'} закрыта по ${how} ${exit.price}: ${pnl >= 0 ? '+' : ''}${pnl.toFixed(2)}$.${against}`,
    })
    sfx.play(pnl >= 0 ? 'income' : 'loss')
  }
}

/** Mount once at the app root. */
export function usePositionWatcher(): void {
  useEffect(() => {
    let isRunning = false
    const tick = async () => {
      if (isRunning) return
      isRunning = true
      try {
        const symbols = [...new Set(useTrading.getState().positions.map((p) => p.symbol))]
        for (const symbol of symbols) await checkSymbol(symbol)
      } catch (error) {
        console.warn('Position check failed', error)
      } finally {
        isRunning = false
      }
    }
    void tick()
    const timer = setInterval(() => void tick(), WATCH_MS)
    return () => clearInterval(timer)
  }, [])
}
