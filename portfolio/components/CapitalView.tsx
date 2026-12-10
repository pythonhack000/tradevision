import { tr } from '../../utils/i18n'
import React, { useCallback, useEffect, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { convert, formatMoney } from '../domain/money'
import { MILESTONE_STEP_USD, milestoneFloor, takeNewMilestone } from '../domain/milestones'
import { isStale } from '../data/priceService'
import { METALS } from '../data/types'
import { METAL_LABEL } from '../domain/gold'
import { KIND_LABEL, timeAgo } from '../labels'
import { readSnapshots, recordSnapshot, usePortfolio, type Snapshot } from '../store'
import { useNetWorth } from '../useNetWorth'
import { sfx } from '../sound/sfx'
import { MoneyHud } from './MoneyHud'
import { HeatStars } from './HeatStars'
import { CapitalChart } from './CapitalChart'
import { NewHighCard } from './NewHighCard'
import { ProfitSummary } from './ProfitSummary'
import { HoldingsList } from './HoldingsList'
import { CapitalGauge } from './CapitalGauge'
import { portfolioDayChange } from '../domain/dayChange'
import { usePrivacy } from '../privacy'
import { AddAssetSheet } from './AddAssetSheet'
import { TradingSection } from './TradingSection'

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
  const primaryCcy = usePortfolio((s) => s.primaryCcy)
  const isHidden = usePrivacy((s) => s.isHidden)
  const setPrimaryCcy = usePortfolio((s) => s.setPrimaryCcy)
  const togglePrivacy = usePrivacy((s) => s.toggle)
  const allAssets = usePortfolio((s) => s.assets)
  const cryptoQuotes = usePortfolio((s) => s.crypto)
  // Live: crypto moves against the price a day ago, not the once-a-day snapshot.
  const dayChange = portfolioDayChange(allAssets, cryptoQuotes)
  const [history, setHistory] = useState<Snapshot[]>(readSnapshots)
  const [milestone, setMilestone] = useState<number | null>(null)
  const closeMilestone = useCallback(() => setMilestone(null), [])
  const [isAdding, setIsAdding] = useState(false)
  const [addChoice, setAddChoice] = useState<'wallet' | null>(null)
  const openAdding = (choice: 'wallet' | null = null) => {
    setAddChoice(choice)
    setIsAdding(true)
  }
  const closeAdding = useCallback(() => setIsAdding(false), [])
  // The next $10k mark, as a goal to watch fill up.
  const nextMark = milestoneFloor(totalUsd) + MILESTONE_STEP_USD
  const markProgress = Math.min(1, Math.max(0, (totalUsd - milestoneFloor(totalUsd)) / MILESTONE_STEP_USD))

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

  return (
    <div className={`h-full w-full overflow-y-auto bg-[var(--bg-primary)] ${isHidden ? 'tb-private' : ''}`}>
      {error && (
        <p role="alert" className="border-b border-[var(--accent-red)]/40 bg-[var(--accent-red)]/10 px-6 py-3 text-sm text-[var(--accent-red)]">
          {error}
        </p>
      )}
      <div className="animate-fade-in mx-auto max-w-4xl px-4 pb-28 pt-8 sm:px-8">
        <header className="flex flex-wrap items-start justify-between gap-6">
          <div>
            <p className="text-sm text-[var(--text-secondary)]">{tr('Мой капитал')}</p>
            <span data-money className="block">
              <MoneyHud amount={convert(totalUsd, 'USD', primaryCcy, rates)} prefix={primaryCcy === 'TJS' ? 'SM' : '$'} className="mt-2 block text-[clamp(48px,8vw,104px)]" />
            </span>
            <p data-money className="mt-3 text-sm tabular-nums text-[var(--text-secondary)]">
              {primaryCcy === 'TJS' ? tr('≈ {0} в долларах', formatMoney(totalUsd, 'USD')) : tr('≈ {0} в сомони', formatMoney(convert(totalUsd, 'USD', 'TJS', rates), 'TJS'))}
              {dayChange && Math.abs(dayChange.usd) >= 1 && (
                <span className={`ml-3 ${dayChange.usd >= 0 ? 'text-[var(--tb-money)]' : 'text-[var(--accent-red)]'}`}>
                  {dayChange.usd >= 0 ? '+' : '−'}{formatMoney(Math.abs(dayChange.usd), 'USD')}{tr(' за сутки, ')}{dayChange.pct >= 0 ? '+' : '−'}{Math.abs(dayChange.pct * 100).toFixed(1)}%
                </span>
              )}
            </p>
            {assetsCount > 0 && totalUsd > 0 && (
              <div data-money className="mt-4 max-w-[360px]">
                <div className="flex justify-between text-[12px] text-[var(--text-secondary)] tabular-nums">
                  <span>{tr('до ')}{formatMoney(nextMark, 'USD')}</span>
                  <span>{tr('осталось ')}{formatMoney(nextMark - totalUsd, 'USD')}</span>
                </div>
                <div className="mt-1.5 h-[3px] rounded-full bg-white/[0.08]" role="progressbar" aria-label={tr('До следующей отметки')}
                  aria-valuenow={Math.round(markProgress * 100)} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full rounded-full bg-[var(--tb-money)] transition-[width] duration-700" style={{ width: `${markProgress * 100}%` }} />
                </div>
              </div>
            )}
            {missing.length > 0 && (
              <p role="status" className="mt-2 text-xs text-[var(--accent-red)]">
                {tr('Итог неполный: нет живой цены для ')}{missing.map((k) => KIND_LABEL[k].toLowerCase()).join(', ')}.
              </p>
            )}
          </div>
          <div className="flex w-full flex-wrap items-center justify-between gap-x-5 gap-y-4 sm:w-auto sm:flex-col sm:items-end sm:gap-5">
            <HeatStars level={heat} />
            <div role="radiogroup" aria-label={tr('Валюта капитала')} className="flex gap-3 text-[13px]">
              {(['USD', 'TJS'] as const).map((c) => (
                <button key={c} type="button" role="radio" aria-checked={primaryCcy === c} onClick={() => setPrimaryCcy(c)}
                  className={`relative pb-0.5 ${primaryCcy === c ? 'text-white' : 'text-[var(--text-secondary)] hover:text-white'}`}>
                  {c === 'USD' ? tr('Доллары') : tr('Сомони')}
                  {primaryCcy === c && <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[var(--tb-accent)]" aria-hidden="true" />}
                </button>
              ))}
            </div>
            <button type="button" onClick={togglePrivacy} aria-pressed={isHidden} className="text-[13px] text-[var(--text-secondary)] hover:text-white">
              {isHidden ? tr('Показать суммы') : tr('Скрыть суммы')}
            </button>
            <button type="button" data-sfx="open" onClick={() => openAdding()}
              className="rounded-xl bg-white px-5 py-3 text-[14px] font-semibold text-black hover:bg-white/90">
              {tr('Добавить')}
            </button>
          </div>
        </header>

        {assetsCount > 0 && <ProfitSummary history={history} primary={primaryCcy} />}

        {!isLoading && assetsCount === 0 && (
          <section className="mt-12 max-w-lg">
            <p className="text-[17px] leading-relaxed text-white">{tr('Тут будет всё, чем ты владеешь, в одной цифре.')}</p>
            <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
              {tr('Проще всего начать с кошелька: вставь адрес USDT в сети TRON или биткоина, и баланс подтянется сам. Наличные, золото, квартиру и долги добавишь так же.')}
            </p>
            <button type="button" onClick={() => openAdding()} className="tb-keep-border mt-5 rounded-xl border border-[var(--tb-accent)] px-5 py-2.5 text-[14px] text-[var(--tb-accent)] hover:bg-[var(--tb-accent)] hover:text-black">
              {tr('Добавить первый актив')}
            </button>
          </section>
        )}

        {assetsCount > 0 && <CapitalGauge />}
        {assetsCount > 0 && <HoldingsList onAddWallet={() => openAdding('wallet')} />}

        <TradingSection />

        {history.length > 1 && (
          <section className="mt-12" aria-label={tr('История капитала')}>
            <p className="mb-3 text-sm text-[var(--text-secondary)]">{tr('Как менялся капитал')}</p>
            <CapitalChart history={history} />
          </section>
        )}

        <footer className="mt-12 flex flex-wrap gap-x-8 gap-y-1 text-[11px] text-[var(--text-secondary)]">
          <PriceSource
            label={METALS.map((m) => `${METAL_LABEL[m]} ${metals?.prices[m] ? formatMoney(metals.prices[m] ?? 0, 'USD') : tr('нет цены')}`).join(', ') + tr(' за унцию')}
            source={metals?.source ?? tr('нет связи')}
            asOf={metals?.asOf ?? 0}
          />
          <PriceSource label={tr('Курс сомони {0} за доллар', fx.rates.TJS.toFixed(2))} source={fx.source} asOf={fx.asOf} />
        </footer>
      </div>
      <AddAssetSheet isOpen={isAdding} onClose={closeAdding} initialChoice={addChoice} />
      <AnimatePresence>{milestone !== null && <NewHighCard amountUsd={milestone} onDone={closeMilestone} />}</AnimatePresence>
    </div>
  )
}

function PriceSource({ label, source, asOf }: { label: string; source: string; asOf: number }) {
  return (
    <span>
      {label}, {source}, {timeAgo(asOf)}
      {isStale({ asOf }) && <span className="ml-2 text-[var(--accent-red)]">{tr('устарело')}</span>}
    </span>
  )
}
