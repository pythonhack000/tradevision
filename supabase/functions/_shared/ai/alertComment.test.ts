import { describe, expect, it } from 'vitest'
import { alertCommentMessages, cleanComment, type FiredAlertFacts } from './alertComment.ts'

const alert: FiredAlertFacts = { symbol: 'BTCUSDT', condition: 'above', target: 95_000, now: 95_400, note: 'пробой, ждать ретест 94к', base: 91_000 }
const memory = {
  personal: [{ kind: 'conclusion' as const, text: 'На пробоях входит сразу, без ретеста, и ловит стопы', symbol: 'BTCUSDT' }],
  style: 'Свинг на 4ч, риск 1%',
  knowledge: [{ kind: 'knowledge' as const, text: 'Пробитое сопротивление часто становится поддержкой', symbol: null }],
}

describe('alertCommentMessages', () => {
  it('describes the alert and the reason it was set', () => {
    const [, user] = alertCommentMessages(alert, memory, true)
    expect(user.role).toBe('user')
    expect(user.content).toContain('BTCUSDT')
    expect(user.content).toContain('95000')
    expect(user.content).toContain('пробой, ждать ретест 94к')
  })

  it('includes personal memory and style only for trusted providers', () => {
    const trusted = alertCommentMessages(alert, memory, true)[0].content
    const untrusted = alertCommentMessages(alert, memory, false)[0].content
    expect(trusted).toContain('ловит стопы')
    expect(trusted).toContain('Свинг на 4ч')
    expect(untrusted).not.toContain('ловит стопы')
    expect(untrusted).not.toContain('Свинг на 4ч')
    expect(untrusted).toContain('Пробитое сопротивление')
  })

  it('is Lilith and asks for two short lines without command tags', () => {
    const system = alertCommentMessages(alert, memory, true)[0].content
    expect(system).toContain('Лилит')
    expect(system).toContain('2 коротких')
    expect(system).not.toContain('[REMEMBER:fact|')
  })
})

describe('cleanComment', () => {
  it('strips command tags and collapses whitespace', () => {
    expect(cleanComment('Не лезь сразу.  [DRAW:HORIZONTAL:94000:ретест]\n\nЖди ретест 94к. [REMEMBER:fact|x]')).toBe('Не лезь сразу.\nЖди ретест 94к.')
  })

  it('cuts long text at a word boundary with an ellipsis', () => {
    const out = cleanComment('слово '.repeat(200))
    expect(out!.length).toBeLessThanOrEqual(400)
    expect(out!.endsWith('…')).toBe(true)
    expect(out).not.toMatch(/слов…$/)
  })

  it('returns null for empty or tag-only text', () => {
    expect(cleanComment('   ')).toBeNull()
    expect(cleanComment('[DRAW:HORIZONTAL:1:x]')).toBeNull()
  })
})
