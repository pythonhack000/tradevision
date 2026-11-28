export const ACCENTS = [
  { id: 'sunset', label: 'Закат', hex: '#ff6a2b' },
  { id: 'grove', label: 'Грув', hex: '#36c25a' },
  { id: 'violet', label: 'Фиолет', hex: '#9b6bff' },
  { id: 'gold', label: 'Золото', hex: '#e0b04a' },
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
