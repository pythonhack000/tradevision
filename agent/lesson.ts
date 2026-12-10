import { create } from 'zustand'
import { parseCommands, stripCommands, type ParsedCommand } from './commands'

export type LessonStep = { text: string; commands: ParsedCommand[] }

const STEP_START = /^\s*(?:\*\*)?\s*(?:шаг|step)\s*(\d+)\s*[:.)]\s*(?:\*\*)?\s*/i
/** Reading time per character, and the bounds a step stays on screen. */
const MS_PER_CHAR = 55
const MIN_STEP_MS = 2600
const MAX_STEP_MS = 7000
export const MIN_LESSON_STEPS = 2

/** Splits a lesson reply ("Шаг 1: ... [DRAW:...]") into steps. Null when the reply is not a lesson. */
export function parseLesson(text: string): LessonStep[] | null {
  const steps: string[] = []
  for (const line of text.split('\n')) {
    if (STEP_START.test(line)) steps.push(line.replace(STEP_START, ''))
    else if (steps.length && line.trim()) steps[steps.length - 1] += ` ${line.trim()}`
  }
  if (steps.length < MIN_LESSON_STEPS) return null
  return steps.map((raw) => ({ text: stripCommands(raw).replace(/\*\*/g, ''), commands: parseCommands(raw) }))
}

/** How long a step stays up: long enough to read, never so long it drags. */
export function stepDuration(step: LessonStep): number {
  return Math.min(MAX_STEP_MS, Math.max(MIN_STEP_MS, step.text.length * MS_PER_CHAR))
}

type LessonState = {
  messageId: string | null
  steps: LessonStep[]
  index: number
  isPaused: boolean
  start: (messageId: string, steps: LessonStep[]) => void
  goTo: (index: number) => void
  setPaused: (isPaused: boolean) => void
  stop: () => void
}

/** The lesson being played on the board; the overlay drives it, the chat starts it. */
export const useLesson = create<LessonState>((set) => ({
  messageId: null,
  steps: [],
  index: 0,
  isPaused: false,
  start: (messageId, steps) => set({ messageId, steps, index: 0, isPaused: false }),
  goTo: (index) => set({ index }),
  setPaused: (isPaused) => set({ isPaused }),
  stop: () => set({ messageId: null, steps: [], index: 0, isPaused: false }),
}))
