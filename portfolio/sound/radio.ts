import { soundUrl } from './sfx'

export const STATIONS = [
  { id: 'theme', label: 'Тема', file: 'radio-theme.mp3' },
  { id: 'welcome', label: 'Welcome', file: 'radio-welcome.mp3' },
  { id: 'intro', label: 'Интро', file: 'radio-intro.mp3' },
  { id: 'store', label: '24/7', file: 'store-hum.mp3' },
] as const
export type StationId = (typeof STATIONS)[number]['id']

export type RadioState = {
  station: number
  isPlaying: boolean
  volume: number
  error: string | null
}

const KEY = 'tb.radio'
const DEFAULT_VOLUME = 0.4
/** Share of the radio volume kept while something talks over it (AI reply, alert). */
const DUCK_LEVELS = { voice: 0.35, alert: 0.12 } as const
export type DuckReason = keyof typeof DUCK_LEVELS
const BINS = 128
/** Higher bands carry less energy in music; lift them so every bar moves. */
const BAND_GAIN = [1, 1.25, 1.9, 3]

function readSaved(): Pick<RadioState, 'station' | 'volume'> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { station?: unknown; volume?: unknown }
    const station = typeof raw.station === 'number' && raw.station >= 0 && raw.station < STATIONS.length ? raw.station : 0
    const volume = typeof raw.volume === 'number' && raw.volume >= 0 && raw.volume <= 1 ? raw.volume : DEFAULT_VOLUME
    return { station, volume }
  } catch {
    return { station: 0, volume: DEFAULT_VOLUME }
  }
}

let state: RadioState = { ...readSaved(), isPlaying: false, error: null }
const listeners = new Set<() => void>()
let audio: HTMLAudioElement | null = null
let analyser: AnalyserNode | null = null
let bins: Uint8Array<ArrayBuffer> | null = null
const ducks = new Set<DuckReason>()

/** Volume actually sent to the element: the user's level times the strongest active duck. */
function effectiveVolume(): number {
  const factor = Math.min(1, ...[...ducks].map((r) => DUCK_LEVELS[r]))
  return state.volume * factor
}

const FADE_MS = 280
let fadeFrame = 0

/** Glides the element to the effective volume so ducking never clicks. */
function applyVolume() {
  const el = audio
  if (!el) return
  cancelAnimationFrame(fadeFrame)
  const from = el.volume
  const to = effectiveVolume()
  const started = performance.now()
  const step = (now: number) => {
    const t = Math.min(1, (now - started) / FADE_MS)
    el.volume = from + (to - from) * t
    if (t < 1) fadeFrame = requestAnimationFrame(step)
  }
  fadeFrame = requestAnimationFrame(step)
}

function setState(next: Partial<RadioState>) {
  state = { ...state, ...next }
  try {
    localStorage.setItem(KEY, JSON.stringify({ station: state.station, volume: state.volume }))
  } catch (error) {
    console.warn('Radio settings not saved', error)
  }
  listeners.forEach((l) => l())
}

export function subscribeRadio(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getRadioState(): RadioState {
  return state
}

/** Connects the element to an analyser once, so the equalizer can read real levels. */
function ensureAnalyser(el: HTMLAudioElement) {
  if (analyser) return
  try {
    const ctx = new AudioContext()
    const source = ctx.createMediaElementSource(el)
    analyser = ctx.createAnalyser()
    analyser.fftSize = BINS * 2
    analyser.smoothingTimeConstant = 0.75
    source.connect(analyser)
    analyser.connect(ctx.destination)
    bins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount))
  } catch (error) {
    console.warn('Equalizer unavailable, playing without it', error)
  }
}

function element(): HTMLAudioElement {
  if (!audio) {
    audio = new Audio()
    audio.loop = true
    audio.crossOrigin = 'anonymous'
    audio.addEventListener('error', () => setState({ isPlaying: false, error: 'Файл станции не найден в public/sounds' }))
  }
  return audio
}

async function startCurrent() {
  const el = element()
  const file = STATIONS[state.station].file
  const url = soundUrl(file)
  if (!el.src.endsWith(url)) el.src = url
  el.volume = effectiveVolume()
  ensureAnalyser(el)
  try {
    await el.play()
    setState({ isPlaying: true, error: null })
  } catch (error) {
    console.warn('Radio could not start', error)
    setState({ isPlaying: false, error: 'Браузер не дал включить звук, нажми ещё раз' })
  }
}

export const radio = {
  toggle: async () => {
    if (state.isPlaying) {
      element().pause()
      setState({ isPlaying: false })
      return
    }
    await startCurrent()
  },
  tune: async (index: number) => {
    setState({ station: (index + STATIONS.length) % STATIONS.length })
    await startCurrent()
  },
  next: () => radio.tune(state.station + 1),
  prev: () => radio.tune(state.station - 1),
  setVolume: (volume: number) => {
    const v = Math.min(1, Math.max(0, volume))
    setState({ volume: v })
    applyVolume()
  },
  /** Lowers the radio under a voice or alert; call again with false to bring it back. */
  duck: (reason: DuckReason, isOn: boolean) => {
    if (isOn) ducks.add(reason)
    else ducks.delete(reason)
    applyVolume()
  },
  /** Levels 0..1 for `count` bars on log-spaced bands (music lives in the low bins), or null when idle. */
  levels: (count: number): number[] | null => {
    if (!state.isPlaying || !analyser || !bins) return null
    analyser.getByteFrequencyData(bins)
    const usable = Math.floor(bins.length * 0.35)
    return Array.from({ length: count }, (_, i) => {
      const from = Math.floor(Math.pow(usable, i / count))
      const to = Math.max(from + 1, Math.floor(Math.pow(usable, (i + 1) / count)))
      const slice = bins!.slice(from, to)
      const avg = slice.reduce((sum, v) => sum + v, 0) / Math.max(1, slice.length)
      return Math.min(1, Math.pow(avg / 255, 0.7) * 1.15 * (BAND_GAIN[i] ?? 1))
    })
  },
}
