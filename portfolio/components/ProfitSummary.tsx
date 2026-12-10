import { tr } from '../../utils/i18n'
import type { PrimaryCcy, Snapshot } from '../store'
import { usePortfolio } from '../store'
import { useNetWorth } from '../useNetWorth'
import { convert, formatMoney } from '../domain/money'
import { periodChange, portfolioProfit } from '../domain/profit'

const PERIODS = [
  { days: 1, label: tr('За день') },
  { days: 7, label: tr('За неделю') },
  { days: 30, label: tr('За месяц') },
] as const

type Props = { history: readonly Snapshot[]; primary: PrimaryCcy }

function signed(usd: number, primary: PrimaryCcy, rates: Parameters<typeof convert>[3]): string {
  const sign = usd > 0 ? '+' : usd < 0 ? '−' : ''
  return `${sign}${formatMoney(Math.abs(convert(usd, 'USD', primary, rates)), primary)}`
}

function pctText(share: number): string {
  const p = share * 100
  return `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p).toFixed(1)}%`
}

/** The answer to "how much have I made": profit on everything with a known cost, plus day, week and month moves. */
export function ProfitSummary({ history, primary }: Props) {
  const assets = usePortfolio((s) => s.assets)
  const { prices, rates } = useNetWorth()
  const profit = portfolioProfit(assets, prices, rates)
  const today = new Date().toISOString().slice(0, 10)
  const periods = PERIODS.map((p) => ({ ...p, change: periodChange(history, p.days, today) })).filter((p) => p.change)
  const isUp = profit.gainUsd >= 0

  return (
    <section aria-label={tr('Прибыль')} className="mt-8 border-y border-[var(--border-color)] py-5">
      {profit.tracked > 0 ? (
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <span className="text-sm text-[var(--text-secondary)]">{isUp ? tr('Поднял') : tr('В минусе на')}</span>
          <span data-money className={`text-[clamp(28px,4vw,40px)] font-semibold tabular-nums ${isUp ? 'text-[var(--tb-money)]' : 'text-[var(--accent-red)]'}`}>
            {signed(profit.gainUsd, primary, rates)}
          </span>
          <span data-money className={`text-lg tabular-nums ${isUp ? 'text-[var(--tb-money)]' : 'text-[var(--accent-red)]'}`}>{pctText(profit.pct)}</span>
          <span data-money className="w-full text-sm tabular-nums text-[var(--text-secondary)]">
            {tr('Вложил ')}{formatMoney(convert(profit.investedUsd, 'USD', primary, rates), primary)}{tr(', сейчас это ')}{formatMoney(convert(profit.worthUsd, 'USD', primary, rates), primary)}
            {profit.tracked < profit.total && tr('. Учтено {0} из {1} активов: у остальных не указано «Вложил»', profit.tracked, profit.total)}
          </span>
        </div>
      ) : (
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
          {tr('Чтобы видеть, сколько ты поднял, укажи у активов, сколько в них вложил: кнопка «Изменить» у каждого актива ниже.')}
        </p>
      )}
      {periods.length > 0 && (
        <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm">
          {periods.map((p) => (
            <div key={p.days} className="flex items-baseline gap-2">
              <dt className="text-[var(--text-secondary)]">{p.label}</dt>
              <dd data-money className={`tabular-nums ${p.change!.usd >= 0 ? 'text-white' : 'text-[var(--accent-red)]'}`}>
                {signed(p.change!.usd, primary, rates)} <span className="text-[var(--text-secondary)]">{pctText(p.change!.pct)}</span>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  )
}
