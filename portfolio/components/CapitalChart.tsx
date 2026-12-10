import { LOCALE, tr } from '../../utils/i18n'
import { useMemo, useState, type PointerEvent } from 'react'
import type { Snapshot } from '../store'
import { formatMoney } from '../domain/money'

const RANGES = [
  { days: 7, label: tr('7 дней') },
  { days: 30, label: tr('Месяц') },
  { days: 90, label: tr('3 месяца') },
  { days: 0, label: tr('Всё') },
] as const
const W = 800
const H = 180
const PAD_Y = 12

/** Snapshots within the last `days` (0 = all), oldest first. */
export function sliceHistory(history: readonly Snapshot[], days: number, today: string): Snapshot[] {
  if (days === 0) return [...history]
  const from = new Date(`${today}T00:00:00Z`)
  from.setUTCDate(from.getUTCDate() - days)
  const limit = from.toISOString().slice(0, 10)
  return history.filter((s) => s.day >= limit)
}

function dayLabel(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long' })
}

/** Net worth over time with ranges and a readout under the pointer. */
export function CapitalChart({ history }: { history: readonly Snapshot[] }) {
  const [days, setDays] = useState<number>(30)
  const [hover, setHover] = useState<number | null>(null)
  const today = new Date().toISOString().slice(0, 10)
  const points = useMemo(() => sliceHistory(history, days, today), [history, days, today])

  if (points.length < 2) {
    return <p className="text-sm text-[var(--text-secondary)]">{tr('График появится со второго дня: снимок капитала пишется при каждом заходе.')}</p>
  }

  const values = points.flatMap((p) => (p.investedUsd ? [p.usd, p.investedUsd] : [p.usd]))
  const min = Math.min(...values)
  const span = Math.max(...values) - min || 1
  const x = (i: number) => (i / (points.length - 1)) * W
  const y = (v: number) => H - PAD_Y - ((v - min) / span) * (H - PAD_Y * 2)
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.usd).toFixed(1)}`).join(' ')
  // "Put in" line, only over the days that recorded it.
  const investedLine = points
    .map((p, i) => (p.investedUsd ? `${x(i).toFixed(1)},${y(p.investedUsd).toFixed(1)}` : null))
    .reduce<string[]>((parts, pt, i, all) => {
      if (!pt) return parts
      return [...parts, `${i > 0 && all[i - 1] ? 'L' : 'M'}${pt}`]
    }, [])
    .join(' ')
  const first = points[0].usd
  const last = points[points.length - 1].usd
  const delta = last - first
  const isUp = delta >= 0
  const color = isUp ? 'var(--tb-money)' : 'var(--accent-red)'
  const shown = hover === null ? points[points.length - 1] : points[hover]

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const share = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
    setHover(Math.round(share * (points.length - 1)))
  }

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <p data-money className="text-sm tabular-nums">
          <span className="text-white">{formatMoney(shown.usd, 'USD')}</span>
          <span className="ml-2 text-[var(--text-secondary)]">{dayLabel(shown.day)}</span>
          {shown.investedUsd ? <span className="ml-3 text-[var(--text-secondary)]">{tr('вложено ')}{formatMoney(shown.investedUsd, 'USD')}</span> : null}
          {hover === null && (
            <span className="ml-3" style={{ color }}>
              {isUp ? '+' : '−'}{formatMoney(Math.abs(delta), 'USD')}{tr(' за период')}{first > 0 ? `, ${isUp ? '+' : '−'}${Math.abs((delta / first) * 100).toFixed(1)}%` : ''}
            </span>
          )}
        </p>
        <div role="tablist" aria-label={tr('Период графика')} className="flex gap-4 text-[13px]">
          {RANGES.map((r) => (
            <button key={r.days} type="button" role="tab" aria-selected={days === r.days} onClick={() => setDays(r.days)}
              className={`relative pb-1 ${days === r.days ? 'text-white' : 'text-[var(--text-secondary)] hover:text-white'}`}>
              {r.label}
              {days === r.days && <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[var(--tb-accent)]" aria-hidden="true" />}
            </button>
          ))}
        </div>
      </div>
      <svg data-money viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="mt-3 h-44 w-full touch-none"
        role="img" aria-label={tr('История капитала')} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        <defs>
          <linearGradient id="capFill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.18" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${line} L${W},${H} L0,${H} Z`} fill="url(#capFill)" />
        {investedLine && (
          <path d={investedLine} fill="none" stroke="rgba(238,237,230,0.55)" strokeWidth="1.5" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />
        )}
        <path d={line} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
        {hover !== null && (
          <>
            <line x1={x(hover)} x2={x(hover)} y1={0} y2={H} stroke="rgba(238,237,230,0.25)" vectorEffect="non-scaling-stroke" />
            <circle cx={x(hover)} cy={y(points[hover].usd)} r="4" fill={color} vectorEffect="non-scaling-stroke" />
          </>
        )}
      </svg>
      {investedLine && <p className="mt-2 text-[12px] text-[var(--text-secondary)]">{tr('Пунктир — сколько вложено, сплошная — сколько это стоит.')}</p>}
    </div>
  )
}
