import { tr } from '../../utils/i18n'
import { createSoundKit, type SoundKit } from './soundKit'
import { classifyClick } from './classify'

/** App events that make a sound. Every one is synthesized in soundKit.ts, no audio files. */
export const SFX_EVENTS = [
  'select', 'move', 'back', 'open', 'timeframe', 'toolPick', 'toggle', 'delete',
  'send', 'aiDone', 'saved', 'newHigh', 'heatUp', 'loss', 'chalk',
  'action', 'note', 'alert', 'income',
] as const
export type SfxEvent = (typeof SFX_EVENTS)[number]

export const SFX_LABEL: Record<SfxEvent, string> = {
  select: tr('Нажатие'),
  move: tr('Переключение вкладки'),
  back: tr('Отмена и закрытие'),
  open: tr('Открытие панели'),
  timeframe: tr('Смена таймфрейма'),
  toolPick: tr('Инструмент рисования'),
  toggle: tr('Переключатель и индикатор'),
  delete: tr('Удаление'),
  send: tr('Вопрос ИИ отправлен'),
  aiDone: tr('ИИ ответил'),
  saved: tr('Актив сохранён'),
  newHigh: tr('Новый рекорд капитала'),
  heatUp: tr('Предупреждение'),
  loss: tr('Капитал упал'),
  chalk: tr('Штрих ИИ на графике'),
  action: tr('ИИ выполнил действие'),
  note: tr('ИИ записал в журнал'),
  alert: tr('Сработал ценовой алерт'),
  income: tr('Пополнение кошелька'),
}

const MUTE_KEY = 'tb.sfx.muted'

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function safeSet(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch (error) {
    console.warn('Settings not saved', error)
  }
}

type Sfx = {
  unlock: () => void
  play: (event: SfxEvent) => void
  /** One soft note, for playing a value under the pointer. */
  tone: (midi: number) => void
  setMuted: (m: boolean) => void
  isMuted: () => boolean
}

function createSfx(kit: SoundKit): Sfx {
  let muted = safeGet(MUTE_KEY) === '1'
  return {
    unlock: kit.unlock,
    play: (event) => { if (!muted) kit.play(event) },
    tone: (midi) => { if (!muted) kit.tone(midi) },
    setMuted: (m) => {
      muted = m
      safeSet(MUTE_KEY, m ? '1' : '0')
    },
    isMuted: () => muted,
  }
}

export const sfx = createSfx(createSoundKit())

/**
 * Call once at app start. Unlocks audio on the first gesture (browsers block it before),
 * then gives every control on the site a sound: buttons, tabs, selects, Escape.
 */
export function installSfxUnlock() {
  const onGesture = () => sfx.unlock()
  window.addEventListener('pointerdown', onGesture, { once: true })
  window.addEventListener('keydown', onGesture, { once: true })

  document.addEventListener(
    'click',
    (e) => {
      if (!(e.target instanceof Element)) return
      const event = classifyClick(e.target)
      if (event) sfx.play(event)
    },
    true,
  )
  document.addEventListener(
    'change',
    (e) => {
      if (e.target instanceof HTMLSelectElement && !e.target.closest('[data-sfx="none"]')) sfx.play('move')
    },
    true,
  )
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') sfx.play('back')
  })
}
