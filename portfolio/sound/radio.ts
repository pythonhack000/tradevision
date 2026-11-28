import { soundUrl } from './sfx'

export const STATIONS = [
  { id: 'off', label: 'Выкл', file: null },
  { id: 'theme', label: 'Тема', file: 'radio-theme.mp3' },
  { id: 'welcome', label: 'Welcome', file: 'radio-welcome.mp3' },
  { id: 'intro', label: 'Интро', file: 'radio-intro.mp3' },
  { id: 'store', label: '24/7', file: 'store-hum.mp3' },
] as const
export type StationId = (typeof STATIONS)[number]['id']

const RADIO_VOLUME = 0.35
let audio: HTMLAudioElement | null = null

/** Plays a looping station; returns false if the file is missing or playback is blocked. */
export async function tuneRadio(id: StationId): Promise<boolean> {
  audio?.pause()
  audio = null
  const station = STATIONS.find((s) => s.id === id)
  if (!station?.file) return true
  const el = new Audio(soundUrl(station.file))
  el.loop = true
  el.volume = RADIO_VOLUME
  audio = el
  try {
    await el.play()
    return true
  } catch (error) {
    console.warn('Radio could not start', error)
    audio = null
    return false
  }
}
