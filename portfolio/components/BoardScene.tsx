import { tr } from '../../utils/i18n'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { motion } from 'motion/react'
import type { Kind } from '../data/types'
import { KIND_LABEL } from '../labels'
import type { Snapshot } from '../store'
import { chalkLine, chalkShade, doodle, DOODLE_BOX } from '../board/doodles'
import { boardWidth, ridge, standUp, type Standing } from '../board/scene'
import { EASE } from '../motion'
import { sfx } from '../sound/sfx'
import { pitchFor } from '../sound/melody'

const H = 340
const RIDGE_TOP = 26
const GROUND = 272
const RIDGE_BOTTOM = GROUND - 46
/** With no ridge yet, the empty sky above the things is cut. */
const EMPTY_SKY = 90
const DRAW_S = 0.9
const STAGGER_S = 0.14

type Props = {
  byKind: Record<Kind, number>
  /** Days to draw as the ridge behind; fewer than two leaves a clear horizon. */
  days: readonly Snapshot[]
  /** Index of the day under the pointer. */
  day: number | null
  onDay: (index: number | null) => void
  money: (usd: number) => string
  onPick: (kind: Kind) => void
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    setWidth(el.clientWidth)
    const watcher = new ResizeObserver(() => setWidth(el.clientWidth))
    watcher.observe(el)
    return () => watcher.disconnect()
  }, [])
  return { ref, width }
}

type DoodleProps = { item: Standing; index: number; isDimmed: boolean; money: (usd: number) => string; onHover: (kind: Kind | null) => void; onPick: (kind: Kind) => void }

function Doodle({ item, index, isDimmed, money, onHover, onPick }: DoodleProps) {
  const { kind, x, size, usd } = item
  const strokes = doodle(kind)
  const scale = size / DOODLE_BOX
  const pick = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    onPick(kind)
  }
  return (
    <g role="button" tabIndex={0} aria-label={`${KIND_LABEL[kind]}: ${money(usd)}`} className="tb-doodle" data-dim={isDimmed || undefined}
      onPointerEnter={() => onHover(kind)} onPointerLeave={() => onHover(null)} onClick={() => onPick(kind)} onKeyDown={pick}>
      <rect x={x - size / 2 - 8} y={GROUND - size} width={size + 16} height={size + (H - GROUND)} fill="transparent" />
      <g transform={`translate(${x - size / 2} ${GROUND - size}) scale(${scale})`} filter="url(#tb-chalk-grain)">
        {strokes.map((s, i) => s.isBody
          ? <path key={i} d={s.d} fill="var(--bg-primary)" />
          : (
            <motion.path key={i} d={s.d} fill="none" stroke="currentColor" strokeWidth={s.width / Math.sqrt(scale)} strokeLinecap="round"
              initial={{ pathLength: 0 }} animate={{ pathLength: 1 }}
              transition={{ duration: DRAW_S, ease: EASE, delay: index * STAGGER_S + (i / strokes.length) * 0.5 }} />
          ))}
      </g>
      <text x={x} y={GROUND + 30} textAnchor="middle" className="tb-doodle-name">{KIND_LABEL[kind]}</text>
      <text data-money x={x} y={GROUND + 52} textAnchor="middle" className={usd < 0 ? 'tb-doodle-sum is-debt' : 'tb-doodle-sum'}>{money(usd)}</text>
    </g>
  )
}

/** Everything owned, drawn in chalk on one line of ground, with the history of the capital as the mountains behind. */
export function BoardScene({ byKind, days, day, onDay, money, onPick }: Props) {
  const { ref, width: available } = useWidth()
  const [hovered, setHovered] = useState<Kind | null>(null)
  const count = Object.values(byKind).filter((v) => v !== 0).length
  const width = boardWidth(count, available)
  const standing = useMemo(() => standUp(byKind, width), [byKind, width])
  const peaks = useMemo(() => ridge(days.map((d) => d.usd), width, RIDGE_TOP, RIDGE_BOTTOM), [days, width])
  const back = useMemo(() => {
    const pts = peaks.map((p): [number, number] => [p.x, p.y])
    return { line: chalkLine(pts), shade: chalkShade(pts, GROUND), ground: chalkLine([[0, GROUND], [width * 0.4, GROUND + 1], [width, GROUND]], 1.4) }
  }, [peaks, width])
  const tallest = Math.max(1, ...standing.map((s) => Math.abs(s.usd)))

  const hover = (kind: Kind | null) => {
    if (kind && kind !== hovered) sfx.tone(pitchFor(Math.sqrt(Math.abs(byKind[kind]) / tallest)))
    if (kind) onDay(null)
    setHovered(kind)
  }
  const scrub = (e: PointerEvent<SVGSVGElement>) => {
    if (peaks.length < 2 || hovered) return
    const rect = e.currentTarget.getBoundingClientRect()
    const isOverLabels = e.clientY - rect.top > GROUND
    const index = isOverLabels ? null : Math.round(Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)) * (peaks.length - 1))
    if (index === day) return
    if (index !== null) sfx.tone(pitchFor(1 - (peaks[index].y - RIDGE_TOP) / (RIDGE_BOTTOM - RIDGE_TOP)))
    onDay(index)
  }

  return (
    <div ref={ref} className="w-full overflow-x-auto overflow-y-hidden">
      {available > 0 && (
        <svg width={width} height={H} style={{ marginTop: peaks.length < 2 ? -EMPTY_SKY : 0 }} className="block touch-pan-x touch-pan-y select-none" aria-label={tr('Всё, чем ты владеешь, и как менялся капитал')}
          onPointerMove={scrub} onPointerLeave={() => onDay(null)}>
          <defs>
            <filter id="tb-chalk-grain" x="-10%" y="-10%" width="120%" height="120%">
              <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="4" result="dust" />
              <feColorMatrix in="dust" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.6 2.1" result="holes" />
              <feComposite in="SourceGraphic" in2="holes" operator="in" result="chalk" />
              <feMerge><feMergeNode in="chalk" /></feMerge>
            </filter>
          </defs>
          <g key={back.line} data-money className="text-[var(--chalk)]">
            <motion.path d={back.shade} fill="none" stroke="currentColor" strokeWidth={1} initial={{ opacity: 0 }} animate={{ opacity: 0.13 }} transition={{ duration: 0.8, delay: 0.5 }} />
            <motion.path d={back.line} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" opacity={0.5}
              initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.3, ease: EASE }} />
          </g>
          <motion.path d={back.ground} fill="none" stroke="var(--chalk)" strokeWidth={2} strokeLinecap="round" opacity={0.75}
            initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.7, ease: EASE }} />
          {day !== null && peaks[day] && (
            <g pointerEvents="none">
              <line x1={peaks[day].x} x2={peaks[day].x} y1={peaks[day].y} y2={GROUND} stroke="var(--tb-accent)" strokeWidth={1.2} strokeDasharray="3 5" />
              <circle cx={peaks[day].x} cy={peaks[day].y} r={5} fill="var(--tb-accent)" />
            </g>
          )}
          {standing.map((item, i) => (
            <Doodle key={item.kind} item={item} index={i} isDimmed={hovered !== null && hovered !== item.kind} money={money} onHover={hover} onPick={onPick} />
          ))}
        </svg>
      )}
    </div>
  )
}
