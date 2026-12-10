import { tr } from '../../utils/i18n'
import React, { useEffect } from 'react'
import { motion } from 'motion/react'
import { hudMoney } from './MoneyHud'
import { sfx } from '../sound/sfx'

const AUTO_CLOSE_MS = 4200

/** Full-screen title card when capital crosses a new round milestone. Click to close. */
export function NewHighCard({ amountUsd, onDone }: { amountUsd: number; onDone: () => void }) {
  useEffect(() => {
    sfx.play('newHigh')
    const t = setTimeout(onDone, AUTO_CLOSE_MS)
    return () => clearTimeout(t)
  }, [onDone])

  return (
    <motion.div
      role="dialog"
      aria-label={tr('Новый рекорд капитала {0}', hudMoney(amountUsd))}
      onClick={onDone}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 grid cursor-pointer place-items-center bg-black/80"
    >
      <motion.div
        initial={{ scaleY: 0 }}
        animate={{ scaleY: 1 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="absolute inset-x-0 top-[29vh] h-[42vh] origin-center bg-black"
      />
      <div className="relative text-center">
        <motion.p
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="tb-mission-title"
        >
          {tr('Новый рекорд')}
        </motion.p>
        <motion.p
          initial={{ opacity: 0, scale: 1.25 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.45, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="tb-hud-money mt-4 text-[clamp(56px,11vw,150px)]"
        >
          {hudMoney(amountUsd)}
        </motion.p>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1 }} className="mt-5 text-sm text-white/60">
          {tr('Капитал перевалил отметку. Нажми, чтобы закрыть.')}
        </motion.p>
      </div>
    </motion.div>
  )
}
