import { EN } from '../locales/en'
import { SAVAGE } from '../locales/savage'

export type Lang = 'ru' | 'en'
/** How Lilith talks. She swears unless the person asked her not to. */
export type Voice = 'savage' | 'clean'

const LANG_KEY = 'tb.lang'
const VOICE_KEY = 'tb.voice'
/** Browser languages whose speakers get the Russian interface by default. */
const RUSSIAN_READERS = /^(ru|tg|uk|be|kk|ky|uz)\b/i

const isLang = (value: string | null): value is Lang => value === 'ru' || value === 'en'

function detectLang(): Lang {
  // Node (the backtest) has no window and keeps the source language.
  if (typeof window === 'undefined') return 'ru'
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('lang')
    if (isLang(fromUrl)) {
      localStorage.setItem(LANG_KEY, fromUrl)
      return fromUrl
    }
    const saved = localStorage.getItem(LANG_KEY)
    if (isLang(saved)) return saved
  } catch (error) {
    console.warn('Language preference unavailable', error)
  }
  return RUSSIAN_READERS.test(navigator.language) ? 'ru' : 'en'
}

function savedVoice(): Voice | null {
  if (typeof window === 'undefined') return null
  try {
    const saved = localStorage.getItem(VOICE_KEY)
    return saved === 'savage' || saved === 'clean' ? saved : null
  } catch {
    return null
  }
}

/** Fixed for the life of the page: labels in module constants are translated once, at load. */
export const LANG: Lang = detectLang()
export const LOCALE = LANG === 'ru' ? 'ru-RU' : 'en-US'
export const VOICE: Voice = savedVoice() ?? 'savage'
/** False until the first-visit screen has been answered. */
export const hasChosenVoice = (): boolean => savedVoice() !== null

if (typeof document !== 'undefined') document.documentElement.lang = LANG

/** Saves the language and reloads the page in it. */
export function switchLang(lang: Lang): void {
  if (lang === LANG) return
  localStorage.setItem(LANG_KEY, lang)
  const url = new URL(window.location.href)
  url.searchParams.delete('lang')
  window.location.replace(url)
}

/** Saves the voice. Reloads only when it changes, because labels are fixed at load. */
export function chooseVoice(voice: Voice): void {
  localStorage.setItem(VOICE_KEY, voice)
  if (voice !== VOICE) window.location.reload()
}

/** Interface text. The Russian source is the key; `{0}`, `{1}` take the arguments in order. */
export function tr(ru: string, ...args: unknown[]): string {
  const key = ru.trim()
  const savage = VOICE === 'savage' ? SAVAGE[LANG][key] : undefined
  const translated = savage ?? (LANG === 'en' ? EN[key] : undefined)
  const text = translated === undefined ? ru : ru.replace(key, () => translated)
  return args.length ? text.replace(/\{(\d+)\}/g, (_, i) => String(args[Number(i)] ?? '')) : text
}
