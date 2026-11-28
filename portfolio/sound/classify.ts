import type { SfxEvent } from './sfx'

const CLICKABLE = 'button, [role="button"], [role="tab"], [role="radio"], [role="menuitem"], a[href], summary, input[type="checkbox"], input[type="radio"]'
const BACK_WORDS = /\b(close|cancel|back|dismiss)\b|закры|отмен|назад|^нет$|^×$|^✕$/i
const EXPLICIT: readonly string[] = ['select', 'move', 'back', 'saved', 'newHigh', 'heatUp', 'loss', 'chalk']

/** Which sound a click on this element should make, or null for none. */
export function classifyClick(target: Element): SfxEvent | null {
  const control = target.closest(CLICKABLE)
  if (!control) return null
  if (control.matches(':disabled, [aria-disabled="true"]')) return null

  const explicit = target.closest('[data-sfx]')?.getAttribute('data-sfx')
  if (explicit === 'none') return null
  if (explicit && EXPLICIT.includes(explicit)) return explicit as SfxEvent

  const label = [control.getAttribute('aria-label'), control.getAttribute('title'), control.textContent]
    .map((v) => (v ?? '').trim())
    .find((v) => v.length > 0) ?? ''
  if (BACK_WORDS.test(label)) return 'back'
  if (control.closest('[role="tablist"], [role="radiogroup"]')) return 'move'
  return 'select'
}
