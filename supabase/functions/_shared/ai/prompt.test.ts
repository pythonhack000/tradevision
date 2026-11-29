import { describe, expect, it } from 'vitest'
import { assemblePrompt, includePersonalFor, type MemoryRow } from './prompt.ts'
import type { ChatMessage } from './chain.ts'

const messages: ChatMessage[] = [{ role: 'system', content: 'Ты трейдинг-агент.' }, { role: 'user', content: 'Что с BTC?' }]
const personal: MemoryRow[] = [{ kind: 'fact', text: 'Торгует BTC на 4ч', symbol: 'BTCUSDT' }]
const knowledge: MemoryRow[] = [{ kind: 'knowledge', text: 'Риск на сделку не больше 1–2% депозита', symbol: null }]

const base = { messages, personalContext: 'Журнал: лонг от 90k', personal, style: 'Свинг, без плеча', knowledge }

describe('assemblePrompt', () => {
  it('leaves out personal rows, style and personalContext when includePersonal is false', () => {
    const system = assemblePrompt({ ...base, includePersonal: false })[0].content
    expect(system).not.toContain('Торгует BTC на 4ч')
    expect(system).not.toContain('Свинг, без плеча')
    expect(system).not.toContain('Журнал: лонг от 90k')
    expect(system).not.toContain('Что ты знаешь об этом человеке')
  })

  it('includes them when includePersonal is true, style first', () => {
    const system = assemblePrompt({ ...base, includePersonal: true })[0].content
    expect(system).toContain('Что ты знаешь об этом человеке:')
    expect(system).toContain('Журнал: лонг от 90k')
    expect(system.indexOf('Свинг, без плеча')).toBeLessThan(system.indexOf('Торгует BTC на 4ч'))
  })

  it('always includes knowledge and the REMEMBER instruction', () => {
    const system = assemblePrompt({ ...base, includePersonal: false })[0].content
    expect(system).toContain('Твои знания:')
    expect(system).toContain('Риск на сделку не больше 1–2% депозита')
    expect(system).toContain('[REMEMBER:fact|')
  })

  it('keeps the original system text and the rest of the messages', () => {
    const out = assemblePrompt({ ...base, includePersonal: true })
    expect(out[0].content.startsWith('Ты трейдинг-агент.')).toBe(true)
    expect(out.slice(1)).toEqual(messages.slice(1))
  })

  it('does not mutate the input messages', () => {
    const copy = JSON.parse(JSON.stringify(messages))
    assemblePrompt({ ...base, includePersonal: true })
    expect(messages).toEqual(copy)
  })

  it('adds a system message when none exists', () => {
    const out = assemblePrompt({ ...base, messages: [{ role: 'user', content: 'hi' }], includePersonal: false })
    expect(out[0].role).toBe('system')
    expect(out[1]).toEqual({ role: 'user', content: 'hi' })
  })

  it('omits empty blocks', () => {
    const system = assemblePrompt({ ...base, personal: [], style: null, personalContext: '', knowledge: [], includePersonal: true })[0].content
    expect(system).not.toContain('Твои знания:')
    expect(system).not.toContain('Что ты знаешь об этом человеке')
  })
})

describe('Lilith persona', () => {
  it('is in the system prompt for every provider, before the knowledge', () => {
    for (const includePersonal of [true, false]) {
      const system = assemblePrompt({ ...base, includePersonal })[0].content
      expect(system).toContain('Лилит')
      expect(system.indexOf('Лилит')).toBeLessThan(system.indexOf('Твои знания:'))
    }
  })
})

describe('includePersonalFor', () => {
  const trusted = { trainsOnData: false }
  const training = { trainsOnData: true }

  it('shares personal memory with every provider by default (option a)', () => {
    expect(includePersonalFor(training, undefined)).toBe(true)
    expect(includePersonalFor(trusted, undefined)).toBe(true)
  })

  it('keeps it from training providers in trusted_only mode (option b)', () => {
    expect(includePersonalFor(training, 'trusted_only')).toBe(false)
    expect(includePersonalFor(trusted, 'trusted_only')).toBe(true)
  })
})

describe('public providers', () => {
  it('never get personal memory, even in option a', () => {
    expect(includePersonalFor({ trainsOnData: true, isPublic: true }, undefined)).toBe(false)
  })
})
