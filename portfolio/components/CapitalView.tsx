import React, { useCallback, useEffect, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { KINDS } from '../data/types'
import { convert, formatMoney } from '../domain/money'
import { allocationShares } from '../domain/valuation'
import { takeNewMilestone } from '../domain/milestones'
import { isStale } from '../data/priceService'
import { METALS } from '../data/types'
import { METAL_LABEL } from '../domain/gold'
import { KIND_LABEL, timeAgo } from '../labels'
import { readSnapshots, recordSnapshot, usePortfolio, type Snapshot } from '../store'
import { useNetWorth } from '../useNetWorth'
import { sfx } from '../sound/sfx'
import { MoneyHud } from './MoneyHud'
import { HeatStars } from './HeatStars'
import { RadioButton } from './RadioButton'
import { AllocationRing } from './AllocationRing'
import { Sparkline } from './Sparkline'
import { AssetsScreen } from './AssetsScreen'
import { NewHighCard } from './NewHighCard'

const LOSS_ALERT_PCT = 0.03
const LOSS_KEY = 'tb.portfolio.lossDay'

/** Plays the "loss" sound once per day when capital is down 3%+ against the previous snapshot. */
function maybeAnnounceLoss(history: Snapshot[]) {
  if (history.length < 2) return
  const [prev, today] = history.slice(-2)
  if (prev.usd <= 0 || (prev.usd - today.usd) / prev.usd < LOSS_ALERT_PCT) return
  try {
    if (localStorage.getItem(LOSS_KEY) === today.day) return
    localStorage.setItem(LOSS_KEY, today.day)
  } catch {
    return
  }
  sfx.play('loss')
}

export function CapitalView() {
  const { totalUsd, byKind, rates, heat, missing } = useNetWorth()
  const init = usePortfolio((s) => s.init)
  const isLoading = usePortfolio((s) => s.isLoading)
  const assetsCount = usePortfolio((s) => s.assets.length)
  const error = usePortfolio((s) => s.error)
  const metals = usePortfolio((s) => s.metals)
  const fx = usePortfolio((s) => s.rates)
  const [history, setHistory] = useState<Snapshot[]>(readSnapshots)
  const [milestone, setMilestone] = useState<number | null>(null)
  const closeMilestone = useCallback(() => setMilestone(null), [])

  useEffect(() => {
    void init()
  }, [init])

  useEffect(() => {
    if (isLoading || assetsCount === 0) return
    const next = recordSnapshot(totalUsd)
    setHistory(next)
    maybeAnnounceLoss(next)
    const crossed = takeNewMilestone(totalUsd)
    if (crossed !== null) setMilestone(crossed)
  }, [isLoading, assetsCount, totalUsd])

  const shares = allocationShares(byKind)
  const slices = KINDS.map((kind) => ({ kind, share: shares[kind] }))
  const rows = KINDS.filter((k) => byKind[k] !== 0 || missing.includes(k)).sort((a, b) => byKind[b] - byKind[a])

  return (
    <div className="h-full w-full overflow-y-auto bg-[var(--bg-primary)]">
      {error && (
        <p role="alert" className="border-b border-[var(--accent-red)]/40 bg-[var(--accent-red)]/10 px-6 py-3 text-sm text-[var(--accent-red)]">
          {error}
        </p>
      )}
      <div className="animate-fade-in mx-auto max-w-6xl px-4 pb-24 pt-8 sm:px-8">
        <header className="flex flex-wrap items-start justify-between gap-6">
          <div>
            <p className="text-sm text-[var(--text-secondary)]">Мой капитал</p>
            <MoneyHud amount={totalUsd} className="mt-2 block text-[clamp(52px,9vw,120px)]" />
            <p className="mt-3 text-sm tabular-nums text-[var(--text-secondary)]">
              ≈ {formatMoney(convert(totalUsd, 'USD', 'TJS', rates), 'TJS')} в сомони
            </p>
            {missing.length > 0 && (
              <p role="status" className="mt-2 text-xs text-[var(--accent-red)]">
                Итог неполный: нет живой цены для {missing.map((k) => KIND_LABEL[k].toLowerCase()).join(', ')}.
              </p>
            )}
          </div>
          <div className="flex flex-col items-end gap-4">
            <HeatStars level={heat} />
            <RadioButton />
          </div>
        </header>

        {assetsCount > 0 && (
          <section className="mt-12 grid items-center gap-10 md:grid-cols-[260px_1fr]" aria-label="Распределение капитала">
            <AllocationRing slices={slices} size={260} />
            <ul className="divide-y divide-[var(--border-color)] border-y border-[var(--border-color)]">
              {rows.map((kind, i) => (
                <li key={kind} className="grid grid-cols-[1fr_auto_4rem] items-center gap-6 py-3 text-sm">
                  <span className={i === 0 ? 'text-[var(--tb-accent)]' : 'text-white'}>{KIND_LABEL[kind]}</span>
                  <span className={`tabular-nums ${byKind[kind] < 0 ? 'text-[var(--accent-red)]' : 'text-white'}`}>
                    {missing.includes(kind) && byKind[kind] === 0 ? 'нет цены' : formatMoney(byKind[kind], 'USD')}
                  </span>
                  <span className="text-right tabular-nums text-[var(--text-secondary)]">
                    {byKind[kind] < 0 ? 'долг' : `${Math.round(shares[kind] * 100)}%`}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {history.length > 1 && (
          <section className="mt-12" aria-label="История капитала">
            <p className="mb-3 text-sm text-[var(--text-secondary)]">Как менялся капитал</p>
            <Sparkline points={history} />
          </section>
        )}

        <AssetsScreen />

        <footer className="mt-12 flex flex-wrap gap-x-8 gap-y-1 text-[11px] text-[var(--text-secondary)]">
          <PriceSource
            label={METALS.map((m) => `${METAL_LABEL[m]} ${metals?.prices[m] ? formatMoney(metals.prices[m] ?? 0, 'USD') : 'нет цены'}`).join(', ') + ' за унцию'}
            source={metals?.source ?? 'нет связи'}
            asOf={metals?.asOf ?? 0}
          />
          <PriceSource label={`Курс сомони ${fx.rates.TJS.toFixed(2)} за доллар`} source={fx.source} asOf={fx.asOf} />
        </footer>
      </div>
      <AnimatePresence>{milestone !== null && <NewHighCard amountUsd={milestone} onDone={closeMilestone} />}</AnimatePresence>
    </div>
  )
}

function PriceSource({ label, source, asOf }: { label: string; source: string; asOf: number }) {
  return (
    <span>
      {label}, {source}, {timeAgo(asOf)}
      {isStale({ asOf }) && <span className="ml-2 text-[var(--accent-red)]">устарело</span>}
    </span>
  )
}
