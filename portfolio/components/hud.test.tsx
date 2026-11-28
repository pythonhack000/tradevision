import { hudMoney } from './MoneyHud'
import { readMapping, DEFAULT_MAPPING } from '../sound/sfx'

describe('hudMoney', () => {
  it('pads to eight digits like a game HUD', () => expect(hudMoney(122_909)).toBe('$00122909'))
  it('keeps big numbers whole', () => expect(hudMoney(123_456_789)).toBe('$123456789'))
  it('shows negative capital with a minus', () => expect(hudMoney(-5_000)).toBe('-$00005000'))
  it('rounds to whole units', () => expect(hudMoney(10.6)).toBe('$00000011'))
})

describe('readMapping', () => {
  beforeEach(() => localStorage.clear())
  it('falls back to defaults for unknown files', () => {
    localStorage.setItem('tb.sfx.mapping', JSON.stringify({ select: 'evil.js', saved: 'sfx-025.mp3' }))
    const m = readMapping()
    expect(m.select).toBe(DEFAULT_MAPPING.select)
    expect(m.saved).toBe('sfx-025.mp3')
  })
  it('survives corrupt JSON', () => {
    localStorage.setItem('tb.sfx.mapping', '{nope')
    expect(readMapping()).toEqual(DEFAULT_MAPPING)
  })
})
