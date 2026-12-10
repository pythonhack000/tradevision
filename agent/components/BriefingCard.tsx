import { tr } from '../../utils/i18n'
import { useEffect } from 'react'
import { motion } from 'motion/react'
import { EASE, ENTER } from '../../portfolio/motion'
import { sfx, soundUrl } from '../../portfolio/sound/sfx'
import { getRadioState } from '../../portfolio/sound/radio'
import type { Briefing } from '../briefing'

type Props = { briefing: Briefing; onDiscuss: () => void; onClose: () => void }

const INTRO_FILE = 'radio-intro.mp3'
const INTRO_VOLUME = 0.35
const INTRO_PLAY_MS = 9000
const INTRO_FADE_MS = 1200
const LINE_STAGGER = 0.08

/**
 * Plays the radio intro under the briefing. Browsers block sound before the first tap,
 * so a blocked start retries on the first pointer press. Returns a stop function.
 */
function playIntro(): () => void {
  if (sfx.isMuted() || getRadioState().isPlaying) return () => {}
  const audio = new Audio(soundUrl(INTRO_FILE))
  audio.volume = INTRO_VOLUME
  let fadeTimer = 0
  let stopTimer = 0
  const fadeOut = () => {
    const started = performance.now()
    const from = audio.volume
    const step = () => {
      const t = Math.min(1, (performance.now() - started) / INTRO_FADE_MS)
      audio.volume = from * (1 - t)
      if (t < 1) fadeTimer = requestAnimationFrame(step)
      else audio.pause()
    }
    fadeTimer = requestAnimationFrame(step)
  }
  const start = () => {
    audio.play().then(() => { stopTimer = window.setTimeout(fadeOut, INTRO_PLAY_MS) }).catch(() => {
      window.addEventListener('pointerdown', start, { once: true })
    })
  }
  start()
  return () => {
    window.removeEventListener('pointerdown', start)
    clearTimeout(stopTimer)
    if (!audio.paused) fadeOut()
    else cancelAnimationFrame(fadeTimer)
  }
}

/** "While you were away" card shown once after a long break. */
export function BriefingCard({ briefing, onDiscuss, onClose }: Props) {
  useEffect(() => playIntro(), [])

  return (
    <div className="fixed inset-x-0 top-16 z-[80] flex justify-center px-4 pointer-events-none">
    <motion.section
      role="dialog"
      aria-label={tr('Брифинг')}
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: ENTER, ease: EASE }}
      className="pointer-events-auto w-full max-w-[440px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-panel)] p-4 shadow-2xl"
    >
      <h2 className="text-[13px] font-semibold text-white/90 border-l-2 border-[var(--tb-accent)] pl-2.5">{briefing.title}</h2>
      <dl className="mt-3 space-y-2 text-[12px]">
        {briefing.lines.map((line, i) => (
          <motion.div
            key={line.id}
            className="grid grid-cols-[84px_1fr] gap-3"
            initial={{ opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.15 + i * LINE_STAGGER, duration: ENTER, ease: EASE }}
          >
            <dt className="text-white/35">{line.label}</dt>
            <dd className="text-white/80 leading-relaxed">{line.text}</dd>
          </motion.div>
        ))}
      </dl>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" data-sfx="back" onClick={onClose} className="h-8 px-3 rounded-lg text-[11px] text-white/50 hover:text-white">
          {tr('Понятно')}
        </button>
        <button type="button" data-sfx="open" onClick={onDiscuss} className="h-8 px-3 rounded-lg bg-white text-black text-[11px] font-medium hover:bg-white/90">
          {tr('Обсудить с ИИ')}
        </button>
      </div>
    </motion.section>
    </div>
  )
}
