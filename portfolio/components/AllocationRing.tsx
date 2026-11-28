import { useState } from 'react'
import { motion } from 'motion/react'
import type { Kind } from '../data/types'
import { KIND_LABEL } from '../labels'
import { EASE, FAST, MENU } from '../motion'

type Slice = { kind: Kind; share: number }
type AllocationRingProps = { slices: Slice[]; size?: number }

const RADIUS = 80
const STROKE = 14
const GAP = 0.012
const CIRC = 2 * Math.PI * RADIUS

export function AllocationRing({ slices, size = 300 }: AllocationRingProps) {
  const [active, setActive] = useState<Kind | null>(null)
  const visible = slices.filter((s) => s.share > 0).sort((a, b) => b.share - a.share)
  const top = visible[0]?.kind
  const focus = visible.find((s) => s.kind === (active ?? top))
  let offset = 0

  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg viewBox="0 0 200 200" width={size} height={size} className="-rotate-90">
        <circle cx={100} cy={100} r={RADIUS} fill="none" stroke="var(--color-line)" strokeWidth={1} />
        {visible.map((slice, index) => {
          const length = Math.max(0, slice.share - (visible.length > 1 ? GAP : 0))
          const dashOffset = -offset * CIRC
          offset += slice.share
          const isFocus = slice.kind === focus?.kind
          return (
            <motion.circle
              key={slice.kind}
              cx={100}
              cy={100}
              r={RADIUS}
              fill="none"
              stroke={index === 0 ? 'var(--color-accent)' : 'var(--color-fg)'}
              strokeOpacity={index === 0 ? 1 : Math.max(0.18, 0.75 - index * 0.14)}
              strokeDashoffset={dashOffset}
              initial={{ strokeDasharray: `0 ${CIRC}`, strokeWidth: STROKE }}
              animate={{ strokeDasharray: `${length * CIRC} ${CIRC}`, strokeWidth: isFocus ? STROKE + 8 : STROKE }}
              transition={{ strokeDasharray: { duration: 0.5, delay: index * 0.05, ease: EASE }, strokeWidth: { duration: FAST, ease: EASE } }}
              onPointerEnter={() => setActive(slice.kind)}
              onPointerLeave={() => setActive(null)}
              style={{ cursor: 'pointer' }}
            />
          )
        })}
      </svg>
      {focus && (
        <motion.div
          key={focus.kind}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: MENU, ease: EASE }}
          className="pointer-events-none absolute inset-0 grid place-content-center text-center"
        >
          <span className="tb-hud-money text-5xl">{Math.round(focus.share * 100)}%</span>
          <span className="mt-1 text-xs text-mute">{KIND_LABEL[focus.kind]}</span>
        </motion.div>
      )}
    </div>
  )
}
