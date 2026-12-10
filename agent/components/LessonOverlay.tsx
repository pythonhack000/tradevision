import { tr } from '../../utils/i18n'
import { useEffect, useRef, type RefObject } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { EASE, ENTER } from '../../portfolio/motion'
import { radio } from '../../portfolio/sound/radio'
import { sfx } from '../../portfolio/sound/sfx'
import { runCommand, type AgentHost } from '../executor'
import { appendReceipt } from '../messages'
import { stepDuration, useLesson } from '../lesson'

/** Pause before a step's first stroke, and between strokes within a step. */
const FIRST_STROKE_MS = 350
const NEXT_STROKE_MS = 450

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Wipes the AI's drawings so a lesson (or a replay) starts on a clean board. */
export async function clearBoardForLesson(messageId: string, host: AgentHost) {
  const cleared = await runCommand(`lesson-clear-${Date.now()}`, { type: 'CLEAR_AI' }, host)
  if (cleared.ok) appendReceipt(messageId, cleared)
}

/**
 * Plays a lesson on the chart: one subtitle per step, that step's chalk strokes,
 * then the next step once there was time to read.
 */
export function LessonOverlay({ hostRef }: { hostRef: RefObject<AgentHost> }) {
  const { messageId, steps, index, isPaused, goTo, setPaused, stop } = useLesson()
  const played = useRef(new Set<string>())
  const isLast = index >= steps.length - 1
  const step = steps[index]

  useEffect(() => {
    radio.duck('voice', messageId !== null)
    return () => radio.duck('voice', false)
  }, [messageId])

  // Draw the current step once, stroke by stroke.
  useEffect(() => {
    if (!messageId || !step) return
    const key = `${messageId}|${index}`
    if (played.current.has(key)) return
    played.current.add(key)
    sfx.play('move')
    void (async () => {
      for (const [i, parsed] of step.commands.entries()) {
        await wait(i === 0 ? FIRST_STROKE_MS : NEXT_STROKE_MS)
        if (useLesson.getState().messageId !== messageId) return
        appendReceipt(messageId, await runCommand(parsed.key, parsed.command, hostRef.current))
      }
    })()
  }, [messageId, index, step, hostRef])

  // Move on once the step had time to be read; stop on the last one.
  useEffect(() => {
    if (!messageId || !step || isPaused || isLast) return
    const t = setTimeout(() => goTo(index + 1), stepDuration(step))
    return () => clearTimeout(t)
  }, [messageId, index, step, isPaused, isLast, goTo])

  const replay = async () => {
    if (!messageId) return
    played.current = new Set()
    await clearBoardForLesson(messageId, hostRef.current)
    goTo(0)
    setPaused(false)
  }

  return (
    <AnimatePresence>
      {messageId && step && (
        <motion.div key="lesson" role="region" aria-label={tr('Урок на графике')} aria-live="polite"
          initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }}
          transition={{ duration: ENTER, ease: EASE }}
          className="absolute left-[var(--tb-inset,0px)] right-0 bottom-10 z-[45] flex justify-center px-4 pointer-events-none">
          <div className="pointer-events-auto w-full max-w-[680px] rounded-xl border border-white/[0.1] bg-[rgba(10,10,10,0.92)] px-5 pt-3 pb-4 shadow-2xl backdrop-blur">
            <div className="flex items-center gap-3">
              <span className="text-[12px] text-white/45 tabular-nums">{tr('Шаг ')}{index + 1}{tr(' из ')}{steps.length}</span>
              <div className="flex flex-1 gap-1" aria-hidden="true">
                {steps.map((_, i) => (
                  <span key={i} className={`h-[3px] flex-1 rounded-full ${i <= index ? 'bg-[var(--tb-accent)]' : 'bg-white/[0.1]'}`} />
                ))}
              </div>
            </div>
            <AnimatePresence mode="wait">
              <motion.p key={index} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
                transition={{ duration: ENTER, ease: EASE }}
                className="mt-2.5 text-[17px] leading-snug text-white">
                {step.text}
              </motion.p>
            </AnimatePresence>
            <div className="mt-3 flex items-center justify-end gap-4 text-[13px]">
              {isLast ? (
                <button type="button" onClick={() => void replay()} className="text-white/60 hover:text-white">{tr('Заново')}</button>
              ) : (
                <>
                  <button type="button" onClick={() => setPaused(!isPaused)} className="text-white/60 hover:text-white">{isPaused ? tr('Продолжить') : tr('Пауза')}</button>
                  <button type="button" onClick={() => goTo(index + 1)} className="text-white/60 hover:text-white">{tr('Дальше')}</button>
                </>
              )}
              <button type="button" onClick={stop} className="rounded-lg bg-white px-3 py-1 font-medium text-black">
                {isLast ? tr('Понятно') : tr('Закрыть')}
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
