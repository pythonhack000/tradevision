import { SFX_EVENTS, type SfxEvent } from './sfx'

const CLICKABLE = 'button, [role="button"], [role="tab"], [role="radio"], [role="menuitem"], a[href], summary, input[type="checkbox"], input[type="radio"]'
const BACK_WORDS = /\b(close|cancel|back|dismiss)\b|закры|отмен|назад|^нет$|^×$|^✕$/i
const DELETE_WORDS = /\b(delete|remove|clear|trash)\b|удал|убра|очист/i

/** Which sound a click on this element should make, or null for none. */
export function classifyClick(target: Element): SfxEvent | null {
  const control = target.closest(CLICKABLE)
  if (!control) return null
  if (control.matches(':disabled, [aria-disabled="true"]')) return null

  const explicit = target.closest('[data-sfx]')?.getAttribute('data-sfx')
  if (explicit === 'none') return null
  if (explicit && (SFX_EVENTS as readonly string[]).includes(explicit)) return explicit as SfxEvent
  if (control.matches('input[type="checkbox"], input[type="radio"], [role="switch"]')) return 'toggle'

  const label = [control.getAttribute('aria-label'), control.getAttribute('title'), control.textContent]
    .map((v) => (v ?? '').trim())
    .find((v) => v.length > 0) ?? ''
  if (BACK_WORDS.test(label)) return 'back'
  if (DELETE_WORDS.test(label)) return 'delete'
  if (control.closest('[role="tablist"], [role="radiogroup"]')) return 'move'
  return 'select'
}
