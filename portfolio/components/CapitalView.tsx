import { LOCALE, tr } from '../../utils/i18n'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { convert, formatMoney } from '../domain/money'
import { takeNewMilestone } from '../domain/milestones'
import { remark, type Remark } from '../domain/remark'
import { portfolioDayChange } from '../domain/dayChange'
import { METAL_LABEL } from '../domain/gold'
import { isStale } from '../data/priceService'
import { METALS, type Kind } from '../data/types'
import { KIND_LABEL, timeAgo } from '../labels'
import { readSnapshots, recordSnapshot, usePortfolio, type Snapshot } from '../store'
import { useNetWorth } from '../useNetWorth'
import { usePrivacy } from '../privacy'
import { sliceHistory } from '../board/scene'
import { sfx } from '../sound/sfx'
import { AddAssetSheet } from './AddAssetSheet'
import { CapitalAside } from './CapitalAside'
import { BoardScene } from './BoardScene'
import { ChalkTotal } from './ChalkTotal'
import { HoldingsList } from './HoldingsList'
import { TradingSection } from './TradingSection'

const REFRESH_MS = 60_000
const LOSS_ALERT_PCT = 0.03
const LOSS_KEY = 'tb.portfolio.lossDay'
const RANGES = [
  { days: 7, label: tr('7 дней'), moved: tr('за неделю') },
  { days: 30, label: tr('Месяц'), moved: tr('за месяц') },
  { days: 90, label: tr('3 месяца'), moved: tr('за 3 месяца') },
  { days: 0, label: tr('Всё'), moved: tr('за всё время') },
] as const
/** What an empty board dreams of, in relative sizes. */
const DREAM = { realEstate: 100, metals: 46, crypto: 70, vehicle: 34, cash: 22, stocks: 0, forex: 0, business: 0, other: 0, debt: 0 } satisfies Record<Kind, number>
const NO_DAYS: readonly Snapshot[] = []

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

function dayLabel(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long' })
}
const sign = (n: number) => (n >= 0 ? '+' : '−')
const pctText = (share: number) => `${sign(share)}${Math.abs(share * 100).toFixed(1)}%`

function say(r: Remark): string {
  switch (r.what) {
    case 'debt': return tr('Долгов многовато: {0}% от всего', r.pct)
    case 'onePlace': return tr('{0} это {1}% всего. Все яйца в одной корзине', KIND_LABEL[r.kind], r.pct)
    case 'noCash': return tr('Живых денег всего {0}%', r.pct)
    case 'allCash': return tr('{0}% лежит наличкой и ничего не делает', r.pct)
    case 'fine': return tr('Разложено нормально')
  }
}

export function CapitalView({ onAskLilith }: { onAskLilith: (prompt: string) => void }) {
  const { totalUsd, byKind, rates, missing } = useNetWorth()
  const { init, refreshWallets, refreshPrices, isLoading, error, assets, crypto, primaryCcy, setPrimaryCcy } = usePortfolio()
  const isHidden = usePrivacy((s) => s.isHidden)
  const togglePrivacy = usePrivacy((s) => s.toggle)
  const [history, setHistory] = useState<Snapshot[]>(readSnapshots)
  const [record, setRecord] = useState<number | null>(null)
  const forgetRecord = useCallback(() => setRecord(null), [])
  const [range, setRange] = useState<number>(30)
  const [day, setDay] = useState<number | null>(null)
  const [isAdding, setIsAdding] = useState(false)
  const [addChoice, setAddChoice] = useState<'wallet' | null>(null)
  const openAdding = (choice: 'wallet' | null = null) => {
    setAddChoice(choice)
    setIsAdding(true)
  }
  const closeAdding = useCallback(() => setIsAdding(false), [])

  const today = new Date().toISOString().slice(0, 10)
  const days = useMemo(() => sliceHistory(history, range, today), [history, range, today])
  const hasAssets = assets.length > 0
  const money = (usd: number) => formatMoney(convert(usd, 'USD', primaryCcy, rates), primaryCcy)
  const signed = (usd: number) => `${sign(usd)}${money(Math.abs(usd))}`
  const past = day === null ? null : days[day] ?? null

  useEffect(() => { void init() }, [init])
  // Money that arrives while the screen is open shows up by itself.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.hidden) return
      void refreshWallets()
      void refreshPrices()
    }, REFRESH_MS)
    return () => clearInterval(timer)
  }, [refreshWallets, refreshPrices])
  useEffect(() => {
    if (isLoading || !hasAssets) return
    const next = recordSnapshot(totalUsd)
    setHistory(next)
    maybeAnnounceLoss(next)
    const crossed = takeNewMilestone(totalUsd)
    if (crossed !== null) setRecord(crossed)
  }, [isLoading, hasAssets, totalUsd])

  const pickKind = (kind: Kind) => document.getElementById(`group-${kind}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  const moved = days.length > 1 ? days[days.length - 1].usd - days[0].usd : null
  const dayMove = portfolioDayChange(assets, crypto)

  return (
    <div className={`h-full w-full overflow-y-auto bg-[var(--bg-primary)] ${isHidden ? 'tb-private' : ''}`}>
      {error && <p role="alert" className="border-b border-[var(--accent-red)]/40 px-6 py-3 text-sm text-[var(--accent-red)]">{error}</p>}

      <div className="tb-cap">
      <div className="px-4 pt-6 sm:px-8 sm:pt-8">
        <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <h1 className="hidden text-sm text-mute sm:block">{tr('Мой капитал')}</h1>
          <div className="flex flex-1 items-center gap-x-5 whitespace-nowrap text-[13px] sm:flex-none">
            <button type="button" data-sfx="toggle" onClick={() => setPrimaryCcy(primaryCcy === 'USD' ? 'TJS' : 'USD')} className="text-mute hover:text-fg">
              {primaryCcy === 'USD' ? tr('В сомони') : tr('В долларах')}
            </button>
            <button type="button" data-sfx="toggle" onClick={togglePrivacy} aria-pressed={isHidden} className="text-mute hover:text-fg">
              {isHidden ? tr('Показать суммы') : tr('Скрыть суммы')}
            </button>
            {hasAssets && <button type="button" data-sfx="open" onClick={() => onAskLilith(tr('Разбери мой капитал: что в нём плохо и что делать дальше? График не трогай.'))} className="hidden text-mute hover:text-fg sm:block">{tr('Разобрать с Лилит')}</button>}
            {hasAssets && <button type="button" data-sfx="open" onClick={() => openAdding()} className="max-sm:ml-auto rounded-xl bg-white px-4 py-2 text-[13px] font-semibold text-black hover:bg-white/90">
              {tr('Добавить')}
            </button>}
          </div>
        </header>
      </div>

      <div className="tb-cap-grid">
      <div className="min-w-0">
      <div className="px-4 sm:px-8">
        <div className="sm:-mt-2">
          <ChalkTotal amount={convert(past?.usd ?? totalUsd, 'USD', primaryCcy, rates)} ccy={primaryCcy} record={record} onRecordSeen={forgetRecord} />
        </div>

        {!hasAssets && !isLoading && (
          <section className="flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-xl">
              <p className="tb-hand text-[30px] leading-tight text-white">{tr('Тут будет всё, чем ты владеешь, в одной цифре.')}</p>
              <p className="mt-2 text-sm leading-relaxed text-mute">
                {tr('Проще всего начать с кошелька: вставь адрес USDT в сети TRON или биткоина, и баланс подтянется сам. Наличные, золото, квартиру и долги добавишь так же.')}
              </p>
            </div>
            <button type="button" data-sfx="open" onClick={() => openAdding()} className="rounded-xl bg-[var(--tb-accent)] px-5 py-2.5 text-[14px] font-medium text-black hover:brightness-110">
              {tr('Добавить первый актив')}
            </button>
          </section>
        )}
        {hasAssets && (
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-8 gap-y-3">
            <p className="tb-hand w-full text-[26px] leading-tight text-[var(--tb-accent)]">{say(remark(byKind))}</p>
            <p className="text-[15px] tabular-nums text-fg/90">
              {past ? dayLabel(past.day) : (
                <>
                  {moved !== null && (
                    <span data-money className={moved < 0 ? 'text-down' : 'text-white'}>
                      {signed(moved)} {RANGES.find((r) => r.days === range)!.moved}
                      {days[0].usd > 0 && <span className="text-mute">, {pctText(moved / days[0].usd)}</span>}
                    </span>
                  )}
                  {dayMove && Math.abs(dayMove.usd) >= 1 && (
                    <span data-money className="ml-4 text-mute first:ml-0">{signed(dayMove.usd)}{tr(' за сутки')}</span>
                  )}
                  {moved === null && !dayMove && <span className="text-mute">{tr('Завтра за этими вещами начнут расти горы: это будет история твоих денег.')}</span>}
                </>
              )}
            </p>
            {history.length > 2 && (
              <div role="tablist" aria-label={tr('Период графика')} className="flex gap-4 text-[13px]">
                {RANGES.map((r) => (
                  <button key={r.days} type="button" role="tab" aria-selected={range === r.days} onClick={() => { setDay(null); setRange(r.days) }}
                    className={range === r.days ? 'text-[var(--tb-accent)]' : 'text-mute hover:text-fg'}>
                    {r.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="mt-2 sm:px-8">
        {hasAssets && <BoardScene byKind={byKind} days={days} day={day} onDay={setDay} money={money} onPick={pickKind} />}
        {!hasAssets && !isLoading && (
          <div className="tb-dream">
            <BoardScene byKind={DREAM} days={NO_DAYS} day={null} onDay={() => {}} money={() => ''} onPick={(k) => openAdding(k === 'crypto' ? 'wallet' : null)} />
          </div>
        )}
      </div>

      </div>
      <div className="tb-cap-side px-4 sm:px-8"><CapitalAside onAddWallet={() => openAdding('wallet')} onFind={pickKind} /></div>
      <div className="min-w-0">
      <div className="px-4 sm:px-8">
        {missing.length > 0 && (
          <p role="status" className="mt-6 text-[14px] text-down">{tr('Итог неполный: нет живой цены для ')}{missing.map((k) => KIND_LABEL[k].toLowerCase()).join(', ')}.</p>
        )}

        {hasAssets && <HoldingsList onAddWallet={() => openAdding('wallet')} />}
        <TradingSection />
        <PriceFooter />
      </div>
      </div>
      </div>
      </div>
      <AddAssetSheet isOpen={isAdding} onClose={closeAdding} initialChoice={addChoice} />
    </div>
  )
}

function PriceFooter() {
  const metals = usePortfolio((s) => s.metals)
  const fx = usePortfolio((s) => s.rates)
  const metalPrices = METALS.map((m) => `${METAL_LABEL[m]} ${metals?.prices[m] ? formatMoney(metals.prices[m] ?? 0, 'USD') : tr('нет цены')}`).join(', ')
  return (
    <footer className="mt-12 flex flex-wrap gap-x-8 gap-y-1 text-[11px] text-mute">
      <PriceSource label={metalPrices + tr(' за унцию')} source={metals?.source ?? tr('нет связи')} asOf={metals?.asOf ?? 0} />
      <PriceSource label={tr('Курс сомони {0} за доллар', fx.rates.TJS.toFixed(2))} source={fx.source} asOf={fx.asOf} />
    </footer>
  )
}

function PriceSource({ label, source, asOf }: { label: string; source: string; asOf: number }) {
  return (
    <span>
      {label}, {source}, {timeAgo(asOf)}
      {isStale({ asOf }) && <span className="ml-2 text-down">{tr('устарело')}</span>}
    </span>
  )
}
