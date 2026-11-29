import { useCallback, useEffect, useRef, useState } from 'react'
import type { DrawingObject } from '../types'
import { recordSnapshot, selectPrices, usePortfolio } from '../portfolio/store'
import { netWorth } from '../portfolio/domain/valuation'
import { findTriggered, useAlerts, type AgentAlert } from './alerts'
import { useJournal } from './journal'
import { readVisit, writeVisit, type Visit } from './visit'
import { buildBriefing, fetchRangeSince, type Briefing, type Range } from './briefing'

const VISIT_SAVE_MS = 60_000

function currentTotalUsd(): number | null {
  const s = usePortfolio.getState()
  if (s.isLoading || s.assets.length === 0) return null
  return netWorth(s.assets, selectPrices(s), s.rates.rates).totalUsd
}

/** Alerts the price crossed while the page was closed, marked as triggered. */
async function collectMissed(since: number): Promise<{ alert: AgentAlert; range: Range }[]> {
  const active = useAlerts.getState().alerts.filter((a) => a.isActive)
  const symbols = [...new Set(active.map((a) => a.symbol))]
  const results = await Promise.allSettled(symbols.map(async (sym) => ({ sym, range: await fetchRangeSince(sym, since) })))
  const missed = results.flatMap((r) => {
    if (r.status === 'rejected') {
      console.warn('Could not check missed alerts', r.reason)
      return []
    }
    const { sym, range } = r.value
    if (!range) return []
    return findTriggered(active, sym, range.low, range.high).map((alert) => ({ alert, range }))
  })
  if (missed.length) useAlerts.getState().markTriggered(missed.map((m) => m.alert.id))
  return missed
}

/**
 * Builds the "while you were away" briefing once per session, after a long enough break,
 * and keeps the visit record fresh so the next briefing knows where things stood.
 */
export function useBriefing(symbol: string, price: number, drawingsOf: (symbol: string) => readonly DrawingObject[]) {
  const [briefing, setBriefing] = useState<Briefing | null>(null)
  /** False until alerts missed while away are collected, so live checks do not grab them first. */
  const [isReady, setIsReady] = useState(false)
  const previous = useRef<Visit | null>(readVisit())
  const hasRun = useRef(false)
  const latest = useRef({ symbol, price })
  latest.current = { symbol, price }

  useEffect(() => {
    if (hasRun.current || price <= 0) return
    hasRun.current = true
    const last = previous.current
    void (async () => {
      try {
        await usePortfolio.getState().init()
      } catch (error) {
        console.warn('Capital not loaded for briefing', error)
      }
      if (!last) {
        setIsReady(true)
        return
      }
      const missed = await collectMissed(last.at)
      const levels = [
        ...drawingsOf(symbol).filter((d) => d.tool === 'horizontal').map((d) => d.start.price),
        ...useAlerts.getState().alerts.filter((a) => a.isActive && a.symbol === symbol).map((a) => a.targetPrice),
      ]
      setBriefing(buildBriefing({
        now: Date.now(), last, symbol, price, totalUsd: currentTotalUsd(),
        missed, levels, notes: useJournal.getState().notes,
      }))
      setIsReady(true)
    })()
  }, [symbol, price, drawingsOf])

  useEffect(() => {
    const save = () => {
      const { symbol: sym, price: p } = latest.current
      const stored = readVisit()
      const prices = { ...(stored?.prices ?? previous.current?.prices ?? {}), ...(p > 0 ? { [sym]: p } : {}) }
      const total = currentTotalUsd()
      // Day/week/month changes need a snapshot from every visit, not only when the Capital tab was open.
      if (total !== null) recordSnapshot(total)
      writeVisit({ at: Date.now(), prices, totalUsd: total ?? stored?.totalUsd ?? null })
    }
    const onHide = () => document.visibilityState === 'hidden' && save()
    const id = setInterval(save, VISIT_SAVE_MS)
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', save)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', save)
    }
  }, [])

  const dismiss = useCallback(() => setBriefing(null), [])
  return { briefing, dismiss, isReady }
}
