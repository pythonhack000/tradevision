import { describe, expect, it } from 'vitest'
import { DEFAULT_SPEECH, parseStart, speechRules } from './speech'
import { closedHeadline } from './positions/positions'
import { warningLine } from './news/warnings'

describe('speech', () => {
  it('reads the language and manners from the link', () => {
    expect(parseStart('/start AbC123xyz_en_clean')).toEqual({ code: 'AbC123xyz', speech: { lang: 'en', voice: 'clean' } })
  })

  it('keeps old links working in Russian', () => {
    expect(parseStart('/start AbC123xyz')).toEqual({ code: 'AbC123xyz', speech: DEFAULT_SPEECH })
    expect(parseStart('/start')).toEqual({ code: null, speech: DEFAULT_SPEECH })
    expect(parseStart('hello')).toBeNull()
  })

  it('adds no rules for the default voice', () => {
    expect(speechRules(DEFAULT_SPEECH)).toBe('')
    expect(speechRules({ lang: 'en', voice: 'clean' })).toMatch(/English only.*No swear words/)
  })

  it('swears in English unless asked not to', () => {
    expect(speechRules({ lang: 'en', voice: 'savage' })).toContain('Swear heavily')
  })

  it('writes the trade messages in English', () => {
    const closed = { symbol: 'BTCUSD', side: 'long' as const, accountName: 'Main', entry: 100, exit: 110, reason: 'take' as const, pnl: 10, gate: 'go' as const, againstWeek: { count: 0, pnl: 0 } }
    expect(closedHeadline(closed, 'en')).toBe('Take on BTCUSD long, +$10')
    expect(warningLine({ symbol: 'BTCUSD', side: 'short', entry: 100, stop: 110, price: 100 }, 'en')).toBe('BTCUSD short: now 100, stop 110 (10.0% away)')
  })
})
