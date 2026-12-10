import { tr } from '../../utils/i18n'
import { soundUrl } from './sfx'
import { createSynthRadio, type SynthRadio } from './synthRadio'
import { loadOwnTracks, pickSource, removeOwnTrack, saveOwnTrack, trackProblem, type OwnTrack } from './ownTracks'

export const STATIONS = [
  { id: 'theme', label: tr('Тема'), file: 'radio-theme.mp3' },
  { id: 'welcome', label: 'Welcome', file: 'radio-welcome.mp3' },
  { id: 'intro', label: tr('Интро'), file: 'radio-intro.mp3' },
  { id: 'store', label: '24/7', file: 'store-hum.mp3' },
] as const
export type StationId = (typeof STATIONS)[number]['id']

export type RadioState = {
  station: number
  isPlaying: boolean
  volume: number
  error: string | null
  /** Station id -> name of the visitor's own track for it, kept in this browser only. */
  own: Record<string, string>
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

let state: RadioState = { ...readSaved(), isPlaying: false, error: null, own: {} }
const ownTracks = new Map<string, OwnTrack>()
const ownUrls = new Map<string, string>()

void loadOwnTracks()
  .then((tracks) => {
    Object.entries(tracks).forEach(([id, track]) => ownTracks.set(id, track))
    setState({ own: ownNames() })
  })
  .catch((error) => console.warn('Own radio tracks unavailable', error))

function ownNames(): Record<string, string> {
  return Object.fromEntries([...ownTracks].map(([id, t]) => [id, t.name]))
}

function ownUrl(id: string): string | null {
  const track = ownTracks.get(id)
  if (!track) return null
  const cached = ownUrls.get(id)
  if (cached) return cached
  const url = URL.createObjectURL(track.blob)
  ownUrls.set(id, url)
  return url
}

function forgetUrl(id: string) {
  const url = ownUrls.get(id)
  if (url) URL.revokeObjectURL(url)
  ownUrls.delete(id)
}
const listeners = new Set<() => void>()
let audio: HTMLAudioElement | null = null
let audioCtx: AudioContext | null = null
let analyser: AnalyserNode | null = null
let elementWired = false
/** Built-in station: plays when the station file is not deployed (it is gitignored). */
let synth: SynthRadio | null = null
let synthGain: GainNode | null = null
const fileAvailable = new Map<string, boolean>()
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
  if (synthGain && audioCtx) synthGain.gain.setTargetAtTime(to, audioCtx.currentTime, FADE_MS / 3000)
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

/** One audio graph for both sources, so the equalizer reads whichever one is playing. */
function ensureGraph(): AudioContext | null {
  if (audioCtx) return audioCtx
  try {
    audioCtx = new AudioContext()
    analyser = audioCtx.createAnalyser()
    analyser.fftSize = BINS * 2
    analyser.smoothingTimeConstant = 0.75
    analyser.connect(audioCtx.destination)
    bins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount))
    synthGain = audioCtx.createGain()
    synthGain.gain.value = effectiveVolume()
    synthGain.connect(analyser)
    synth = createSynthRadio(audioCtx, synthGain)
  } catch (error) {
    console.warn('Audio graph unavailable', error)
  }
  return audioCtx
}

function wireElement(el: HTMLAudioElement) {
  if (elementWired || !audioCtx || !analyser) return
  try {
    audioCtx.createMediaElementSource(el).connect(analyser)
    elementWired = true
  } catch (error) {
    console.warn('Equalizer unavailable, playing without it', error)
  }
}

function element(): HTMLAudioElement {
  if (!audio) {
    audio = new Audio()
    audio.loop = true
    audio.crossOrigin = 'anonymous'
  }
  return audio
}

/** Station files are local only; the deployed site has none and falls back to the built-in station. */
async function hasFile(file: string): Promise<boolean> {
  const known = fileAvailable.get(file)
  if (known !== undefined) return known
  try {
    const res = await fetch(soundUrl(file), { method: 'HEAD' })
    const ok = res.ok && (res.headers.get('content-type') ?? '').startsWith('audio')
    fileAvailable.set(file, ok)
    return ok
  } catch {
    fileAvailable.set(file, false)
    return false
  }
}

async function startCurrent() {
  const ctx = ensureGraph()
  if (ctx?.state === 'suspended') await ctx.resume().catch(() => undefined)
  const { id, file } = STATIONS[state.station]
  const own = ownUrl(id)
  const source = pickSource(own !== null, own === null && (await hasFile(file)))
  if (source === 'synth') {
    audio?.pause()
    if (!synth) {
      setState({ isPlaying: false, error: tr('Браузер не умеет играть звук') })
      return
    }
    synth.start(state.station)
    applyVolume()
    setState({ isPlaying: true, error: null })
    return
  }
  synth?.stop()
  const el = element()
  const url = source === 'own' && own ? own : soundUrl(file)
  if (el.src !== url && !el.src.endsWith(url)) el.src = url
  el.volume = effectiveVolume()
  wireElement(el)
  try {
    await el.play()
    setState({ isPlaying: true, error: null })
  } catch (error) {
    console.warn('Radio could not start', error)
    setState({ isPlaying: false, error: tr('Браузер не дал включить звук, нажми ещё раз') })
  }
}

export const radio = {
  toggle: async () => {
    if (state.isPlaying) {
      audio?.pause()
      synth?.stop()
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
  /** Makes a file from the visitor's computer the track of a station, in this browser only. */
  setOwnTrack: async (index: number, file: File) => {
    const problem = trackProblem(file)
    if (problem) {
      setState({ error: problem })
      return
    }
    const { id } = STATIONS[index]
    try {
      await saveOwnTrack(id, { name: file.name, blob: file })
    } catch (error) {
      console.warn('Own track not saved', error)
      setState({ error: tr('Браузер не дал сохранить файл') })
      return
    }
    forgetUrl(id)
    ownTracks.set(id, { name: file.name, blob: file })
    setState({ own: ownNames(), error: null })
    await radio.tune(index)
  },
  clearOwnTrack: async (index: number) => {
    const { id } = STATIONS[index]
    try {
      await removeOwnTrack(id)
    } catch (error) {
      console.warn('Own track not removed', error)
    }
    forgetUrl(id)
    ownTracks.delete(id)
    setState({ own: ownNames() })
    if (state.station === index && state.isPlaying) await startCurrent()
  },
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
