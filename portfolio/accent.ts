import { tr } from '../utils/i18n'
export const ACCENTS = [
  { id: 'sunset', label: tr('Закат'), hex: '#ff6a2b' },
  { id: 'grove', label: tr('Грув'), hex: '#36c25a' },
  { id: 'violet', label: tr('Фиолет'), hex: '#9b6bff' },
  { id: 'gold', label: tr('Золото'), hex: '#e0b04a' },
] as const
export type AccentId = (typeof ACCENTS)[number]['id']

const KEY = 'tb.accent'
const DEFAULT_ACCENT: AccentId = 'sunset'

export function readAccent(): AccentId {
  try {
    const saved = localStorage.getItem(KEY)
    return ACCENTS.some((a) => a.id === saved) ? (saved as AccentId) : DEFAULT_ACCENT
  } catch {
    return DEFAULT_ACCENT
  }
}

export function applyAccent(id: AccentId) {
  const accent = ACCENTS.find((a) => a.id === id) ?? ACCENTS[0]
  document.documentElement.style.setProperty('--tb-accent', accent.hex)
  try {
    localStorage.setItem(KEY, accent.id)
  } catch (error) {
    console.warn('Accent not saved', error)
  }
}

/** Current accent as hex, for canvas and chart libraries that cannot read CSS variables. */
export function accentHex(): string {
  if (typeof document === 'undefined') return ACCENTS[0].hex
  return getComputedStyle(document.documentElement).getPropertyValue('--tb-accent').trim() || ACCENTS[0].hex
}

export function accentRgba(alpha: number): string {
  const hex = accentHex().replace('#', '')
  const n = parseInt(hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex, 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}
