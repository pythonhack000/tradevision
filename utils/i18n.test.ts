import { beforeEach, describe, expect, it, vi } from 'vitest'
import { parseCommands } from '../agent/commands'
import { EN } from '../locales/en'
import { SAVAGE } from '../locales/savage'

async function load(lang: 'ru' | 'en', voice: 'savage' | 'clean' | null) {
  localStorage.setItem('tb.lang', lang)
  if (voice) localStorage.setItem('tb.voice', voice)
  else localStorage.removeItem('tb.voice')
  vi.resetModules()
  return { ...(await import('./i18n')), ...(await import('../agent/voice')) }
}
const args = (s: string) => (s.match(/\{\d+\}/g) ?? []).sort()
const tags = (s: string) => parseCommands(s.replace(/\{\d+\}/g, '1')).map((c) => c.command.type)

describe('i18n', () => {
  beforeEach(() => localStorage.clear())

  it('swears by default and reports that nothing was chosen yet', async () => {
    const i18n = await load('en', null)
    expect(i18n.VOICE).toBe('savage')
    expect(i18n.hasChosenVoice()).toBe(false)
    expect(i18n.tr('Не пущу.')).toContain('Fuck')
  })

  it('keeps the interface clean when the person asked for it', async () => {
    const i18n = await load('en', 'clean')
    expect(i18n.tr('Не пущу.')).toBe('Not letting you in.')
    expect(i18n.voiceRules()).toContain('no swear words')
  })

  it('keeps the spaces around a key and fills the arguments', async () => {
    const i18n = await load('en', 'clean')
    expect(i18n.tr(' по {0}', '95')).toBe(' at 95')
  })

  it('keeps every argument and board command in each translation', () => {
    for (const lines of [EN, SAVAGE.ru, SAVAGE.en]) {
      for (const [ru, text] of Object.entries(lines)) {
        expect(args(text), ru).toEqual(args(ru))
        expect(tags(text), ru).toEqual(tags(ru))
      }
    }
  })

  it('has an English line behind every savage one', () => {
    for (const ru of [...Object.keys(SAVAGE.ru), ...Object.keys(SAVAGE.en)]) expect(EN, ru).toHaveProperty([ru])
  })
})
