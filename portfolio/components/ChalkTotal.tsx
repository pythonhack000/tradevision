import { tr } from '../../utils/i18n'
import { useEffect } from 'react'
import NumberFlow from '@number-flow/react'
import { AnimatePresence, motion } from 'motion/react'
import type { PrimaryCcy } from '../store'
import { formatMoney } from '../domain/money'
import { chalkLoop } from '../board/doodles'
import { EASE } from '../motion'
import { sfx } from '../sound/sfx'

const LOOP_W = 600
const LOOP_H = 200
const LOOP = chalkLoop(LOOP_W, LOOP_H)
const CIRCLED_MS = 7000

type Props = { amount: number; ccy: PrimaryCcy; /** Round mark just crossed, USD: the total gets circled. */ record: number | null; onRecordSeen: () => void }

/** The whole capital as one handwritten number. Crossing a round mark circles it on the board. */
export function ChalkTotal({ amount, ccy, record, onRecordSeen }: Props) {
  useEffect(() => {
    if (record === null) return
    sfx.play('newHigh')
    const t = setTimeout(onRecordSeen, CIRCLED_MS)
    return () => clearTimeout(t)
  }, [record, onRecordSeen])

  return (
    <div className="relative inline-block">
      <span data-money className="tb-chalk-total block">
        <NumberFlow value={Math.round(amount)} locales="en-US" prefix={ccy === 'TJS' ? 'SM ' : undefined}
          format={ccy === 'TJS' ? { maximumFractionDigits: 0 } : { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }} willChange />
      </span>
      <AnimatePresence>
        {record !== null && (
          <motion.div role="status" className="pointer-events-none absolute -bottom-4 -left-6 -right-12 -top-1 sm:-left-10 sm:-right-20 text-[var(--tb-accent)]" exit={{ opacity: 0 }} transition={{ duration: 0.5 }}>
            <svg viewBox={`0 0 ${LOOP_W} ${LOOP_H}`} preserveAspectRatio="none" className="h-full w-full overflow-visible" aria-hidden="true">
              <motion.path d={LOOP} fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" vectorEffect="non-scaling-stroke"
                initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.1, ease: EASE, delay: 0.3 }} />
            </svg>
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.2, duration: 0.4 }}
              className="tb-hand absolute right-0 top-full -rotate-3 whitespace-nowrap text-[26px] sm:bottom-[40%] sm:left-full sm:right-auto sm:top-auto sm:ml-5 sm:text-[34px]">
              <span data-money className="inline-block">{tr('перевалил за {0}', formatMoney(record, 'USD'))}</span>
            </motion.p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
