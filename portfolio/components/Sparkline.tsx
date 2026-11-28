import { motion } from 'motion/react'
import type { Snapshot } from '../store'

const W = 600
const H = 80

export function Sparkline({ points }: { points: Snapshot[] }) {
  if (points.length < 2) {
    return <p className="text-xs text-mute">История начнёт рисоваться со второго дня.</p>
  }
  const values = points.map((p) => p.usd)
  const min = Math.min(...values)
  const span = Math.max(...values) - min || 1
  const d = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${(i / (points.length - 1)) * W},${H - ((p.usd - min) / span) * (H - 8) - 4}`)
    .join(' ')
  const isUp = values[values.length - 1] >= values[0]
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-20 w-full" preserveAspectRatio="none">
      <motion.path
        d={d}
        fill="none"
        stroke={isUp ? 'var(--color-up)' : 'var(--color-down)'}
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1] }}
      />
    </svg>
  )
}
