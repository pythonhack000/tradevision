import { tr } from '../../utils/i18n'
import { createSoundKit, type SoundKit, type SoundName } from './soundKit'
import { classifyClick } from './classify'

/** App events that can make a sound. Each maps to a file in public/sounds or to the built-in synth. */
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
  heatUp: tr('Жара растёт'),
  loss: tr('Капитал упал'),
  chalk: tr('Штрих ИИ на графике'),
  action: tr('ИИ выполнил действие'),
  note: tr('ИИ записал в журнал'),
  alert: tr('Сработал ценовой алерт'),
  income: tr('Пополнение кошелька'),
}

/** Files the owner placed in public/sounds. Missing ones fall back to the synth. */
export const SOUND_FILES = [
  'menu-select.wav',
  'menu-move.wav',
  'menu-back.wav',
  'sfx-001.mp3',
  'sfx-025.mp3',
  'sfx-034.mp3',
  'sfx-037.mp3',
  'sfx-038.mp3',
  'sfx-039.mp3',
  'sfx-040.mp3',
  'sfx-046.mp3',
  'sfx-048.mp3',
  'sfx-069.mp3',
  'sfx-073.mp3',
  'here-we-go-again.mp3',
] as const

export const DEFAULT_MAPPING: Record<SfxEvent, string> = {
  select: 'menu-select.wav',
  move: 'menu-move.wav',
  back: 'menu-back.wav',
  open: 'sfx-073.mp3',
  timeframe: 'sfx-034.mp3',
  toolPick: 'sfx-037.mp3',
  toggle: 'sfx-025.mp3',
  delete: 'sfx-038.mp3',
  send: 'sfx-039.mp3',
  aiDone: 'sfx-040.mp3',
  saved: 'sfx-046.mp3',
  newHigh: 'sfx-001.mp3',
  heatUp: 'sfx-069.mp3',
  loss: 'here-we-go-again.mp3',
  chalk: 'sfx-048.mp3',
  // Every file is already used once; these two get their own synth voices so no event sounds like another.
  action: 'synth',
  note: 'synth',
  alert: 'sfx-001.mp3',
  income: 'synth',
}

const SYNTH_FALLBACK: Record<SfxEvent, SoundName> = {
  select: 'click',
  move: 'click',
  back: 'click',
  open: 'click',
  timeframe: 'click',
  toolPick: 'click',
  toggle: 'click',
  delete: 'click',
  send: 'click',
  aiDone: 'cash',
  saved: 'cash',
  newHigh: 'stinger',
  heatUp: 'heatUp',
  loss: 'heatUp',
  chalk: 'chalk',
  action: 'click',
  note: 'chalk',
  alert: 'stinger',
  income: 'cash',
}

export const SYNTH = 'synth'
const MAP_KEY = 'tb.sfx.mapping'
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

export function readMapping(): Record<SfxEvent, string> {
  try {
    const parsed = JSON.parse(safeGet(MAP_KEY) ?? '{}') as Record<string, unknown>
    return Object.fromEntries(
      SFX_EVENTS.map((e) => {
        const v = parsed[e]
        const valid = v === SYNTH || (typeof v === 'string' && (SOUND_FILES as readonly string[]).includes(v))
        return [e, valid ? (v as string) : DEFAULT_MAPPING[e]]
      }),
    ) as Record<SfxEvent, string>
  } catch {
    return { ...DEFAULT_MAPPING }
  }
}

export function soundUrl(file: string): string {
  return `${import.meta.env.BASE_URL}sounds/${file}`
}

type Sfx = {
  unlock: () => void
  play: (event: SfxEvent) => void
  preview: (file: string) => void
  setMapping: (event: SfxEvent, file: string) => void
  mapping: () => Record<SfxEvent, string>
  setMuted: (m: boolean) => void
  isMuted: () => boolean
}

function createSfx(kit: SoundKit): Sfx {
  let mapping = readMapping()
  let muted = safeGet(MUTE_KEY) === '1'
  const buffers = new Map<string, AudioBuffer | 'missing'>()
  let audioCtx: AudioContext | null = null

  async function load(file: string): Promise<AudioBuffer | null> {
    const cached = buffers.get(file)
    if (cached) return cached === 'missing' ? null : cached
    if (!audioCtx) return null
    try {
      const res = await fetch(soundUrl(file))
      const type = res.headers.get('content-type') ?? ''
      if (!res.ok || !type.startsWith('audio')) throw new Error(`No audio at ${file}`)
      const buffer = await audioCtx.decodeAudioData(await res.arrayBuffer())
      buffers.set(file, buffer)
      return buffer
    } catch (error) {
      console.warn('Sound file unavailable, using synth', error)
      buffers.set(file, 'missing')
      return null
    }
  }

  function playBuffer(buffer: AudioBuffer) {
    if (!audioCtx) return
    const src = audioCtx.createBufferSource()
    src.buffer = buffer
    const gain = audioCtx.createGain()
    gain.gain.value = 0.7
    src.connect(gain).connect(audioCtx.destination)
    src.start()
  }

  return {
    unlock: () => {
      kit.unlock()
      audioCtx = kit.context()
      Object.values(mapping).forEach((f) => f !== SYNTH && void load(f))
    },
    play: (event) => {
      if (muted) return
      const file = mapping[event]
      const buffer = file === SYNTH ? undefined : buffers.get(file)
      if (buffer && buffer !== 'missing') return playBuffer(buffer)
      kit.play(SYNTH_FALLBACK[event])
      if (file !== SYNTH && buffer === undefined) void load(file)
    },
    preview: (file) => {
      if (file === SYNTH) return
      void load(file).then((b) => b && playBuffer(b))
    },
    setMapping: (event, file) => {
      mapping = { ...mapping, [event]: file }
      safeSet(MAP_KEY, JSON.stringify(mapping))
      if (file !== SYNTH) void load(file)
    },
    mapping: () => mapping,
    setMuted: (m) => {
      muted = m
      kit.setMuted(m)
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
