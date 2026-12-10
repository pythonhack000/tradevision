import { tr } from '../../utils/i18n'
import { useEffect, useState } from 'react'
import { sfx } from '../sound/sfx'
import { motion } from 'motion/react'
import { KINDS, type Kind } from '../data/types'
import { KIND_LABEL } from '../labels'
import { usePortfolio } from '../store'
import { useNetWorth } from '../useNetWorth'
import { convert, formatMoney } from '../domain/money'
import { allocationShares } from '../domain/valuation'
import { arcPath, GAUGE_START_DEG, GAUGE_SWEEP_DEG, gaugeSegments } from '../domain/gauge'
import { EASE } from '../motion'

const SIZE = 240
const C = SIZE / 2
const R = 92
const STROKE = 14
const STROKE_ACTIVE = 22
const TICK_IN = R + 16
const TICK_COUNT = 40
const DRAW_S = 1.1
const SEG_STAGGER = 0.12
/** Lead segment glows in the accent; the rest step down in chalk. */
/** Ticks heard while the arc winds up, like a rev counter; once per visit so it never nags. */
const REV_TICKS = 6
let hasRevved = false
const HUD_FONT = "'Pricedown', 'Anton', Impact, sans-serif"
const SHADES = ['rgba(238,237,230,0.78)', 'rgba(238,237,230,0.5)', 'rgba(238,237,230,0.32)', 'rgba(238,237,230,0.2)']

/** Allocation as a dashboard gauge: tap or hover a segment to read it in the centre. */
export function CapitalGauge() {
  const primary = usePortfolio((s) => s.primaryCcy)
  const { byKind, totalUsd, rates } = useNetWorth()
  const shares = allocationShares(byKind)
  const [active, setActive] = useState<Kind | null>(null)
  const hover = (kind: Kind | null) => {
    if (kind && kind !== active) sfx.play('move')
    setActive(kind)
  }

  useEffect(() => {
    if (hasRevved) return
    hasRevved = true
    const timers = Array.from({ length: REV_TICKS }, (_, i) =>
      setTimeout(() => sfx.play('timeframe'), (DRAW_S * 1000 * i) / REV_TICKS))
    return () => timers.forEach(clearTimeout)
  }, [])
  const segments = gaugeSegments(KINDS.filter((k) => byKind[k] > 0), (k: Kind) => byKind[k])
  const color = (i: number) => (i === 0 ? 'var(--tb-accent)' : SHADES[Math.min(i - 1, SHADES.length - 1)])
  const money = (usd: number) => formatMoney(convert(usd, 'USD', primary, rates), primary)
  const centre = active
    ? { title: KIND_LABEL[active], amount: money(byKind[active]), pct: `${Math.max(1, Math.round(shares[active] * 100))}%` }
    : { title: tr('Всего'), amount: money(totalUsd), pct: tr('{0} {1} активов', segments.length, segments.length === 1 ? tr('тип') : segments.length < 5 ? tr('типа') : tr('типов')) }

  return (
    <section aria-label={tr('Распределение капитала')} className="mt-10 flex flex-col items-center gap-8 sm:flex-row sm:items-center sm:gap-12">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} width={SIZE} height={SIZE} className="shrink-0 overflow-visible" role="img"
        aria-label={segments.map((s) => `${KIND_LABEL[s.item]} ${Math.round(shares[s.item] * 100)}%`).join(', ')}>
        {/* Gauge ticks, larger every quarter. */}
        {Array.from({ length: TICK_COUNT + 1 }, (_, i) => {
          const a = ((GAUGE_START_DEG + (GAUGE_SWEEP_DEG * i) / TICK_COUNT) * Math.PI) / 180
          const isMajor = i % (TICK_COUNT / 4) === 0
          const len = isMajor ? 8 : 4
          return (
            <line key={i} x1={C + TICK_IN * Math.cos(a)} y1={C + TICK_IN * Math.sin(a)}
              x2={C + (TICK_IN + len) * Math.cos(a)} y2={C + (TICK_IN + len) * Math.sin(a)}
              stroke={isMajor ? 'rgba(238,237,230,0.4)' : 'rgba(238,237,230,0.14)'} strokeWidth={isMajor ? 1.5 : 1} />
          )
        })}
        <path d={arcPath(C, C, R, GAUGE_START_DEG, GAUGE_START_DEG + GAUGE_SWEEP_DEG)} fill="none" stroke="rgba(238,237,230,0.06)" strokeWidth={STROKE} strokeLinecap="round" />
        {segments.map((s, i) => {
          const isActive = active === s.item
          return (
            <motion.path key={s.item} d={arcPath(C, C, R, s.start, s.end)} fill="none" stroke={color(i)} strokeLinecap="round"
              initial={{ pathLength: 0, strokeWidth: STROKE }} animate={{ pathLength: 1, strokeWidth: isActive ? STROKE_ACTIVE : STROKE }}
              transition={{ pathLength: { duration: DRAW_S, ease: EASE, delay: i * SEG_STAGGER }, strokeWidth: { duration: 0.2 } }}
              style={{ filter: i === 0 ? 'drop-shadow(0 0 8px var(--tb-accent))' : undefined, cursor: 'pointer' }}
              onPointerEnter={() => hover(s.item)} onPointerLeave={() => setActive(null)}
              onClick={() => hover(isActive ? null : s.item)} />
          )
        })}
        <text x={C} y={C - 22} textAnchor="middle" className="fill-[var(--text-secondary)]" style={{ fontSize: 12 }}>{centre.title}</text>
        <text data-money x={C} y={C + 10} textAnchor="middle" style={{ fontSize: 30, fontFamily: HUD_FONT, fill: 'var(--tb-money)', letterSpacing: '0.5px' }}>{centre.amount}</text>
        <text x={C} y={C + 32} textAnchor="middle" style={{ fontSize: 12, fill: active ? 'var(--tb-accent)' : 'var(--text-secondary)' }}>{centre.pct}</text>
      </svg>

      <ul className="w-full max-w-sm space-y-1">
        {segments.map((s, i) => (
          <li key={s.item}>
            <button type="button" onPointerEnter={() => hover(s.item)} onPointerLeave={() => setActive(null)}
              onClick={() => document.getElementById(`group-${s.item}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors ${active === s.item ? 'bg-white/[0.06]' : ''}`}>
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color(i), boxShadow: i === 0 ? '0 0 8px var(--tb-accent)' : undefined }} aria-hidden="true" />
              <span className="flex-1 text-[14px] text-white">{KIND_LABEL[s.item]}</span>
              <span data-money className="text-[13px] tabular-nums text-[var(--text-secondary)]">{money(byKind[s.item])}</span>
              <span className="w-10 text-right text-[14px] font-semibold tabular-nums text-white">{Math.max(1, Math.round(shares[s.item] * 100))}%</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
