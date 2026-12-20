// The whole argument in one picture: what they claim, what happened, what chance gives, what the trade needs.
import { LOCALE } from '../../utils/i18n'

export type RateRow = { label: string; rate: number; tone: 'claim' | 'real' | 'plain' }

const TONE: Record<RateRow['tone'], string> = { claim: 'tb-rate-claim', real: 'bg-[var(--tb-accent)]', plain: 'bg-[var(--chalk)] opacity-60' }

export const percent = (rate: number) => rate.toLocaleString(LOCALE, { style: 'percent', maximumFractionDigits: 0 })

export function RateBars({ rows }: { rows: readonly RateRow[] }) {
  return (
    <dl className="space-y-5">
      {rows.map((row, i) => (
        <div key={row.label}>
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-[14px] text-[var(--text-secondary)]">{row.label}</dt>
            <dd className={`tb-hand num text-[34px] leading-none ${row.tone === 'real' ? 'text-[var(--tb-accent)]' : 'text-[var(--chalk)]'}`}>{percent(row.rate)}</dd>
          </div>
          <div className="mt-1.5 h-[5px] w-full rounded-full bg-white/[0.06]" aria-hidden="true">
            <div className={`tb-rate-bar h-full rounded-full ${TONE[row.tone]}`} style={{ width: `${Math.min(1, row.rate) * 100}%`, animationDelay: `${i * 90}ms` }} />
          </div>
        </div>
      ))}
    </dl>
  )
}
