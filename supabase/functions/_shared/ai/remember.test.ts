import { describe, expect, it } from 'vitest'
import { extractRemember } from './remember.ts'

describe('extractRemember', () => {
  it('extracts a fact and strips it from the reply', () => {
    const res = extractRemember('Понял. [REMEMBER:fact|Торгует BTC на 4ч] Дальше по графику.')
    expect(res.remembered).toEqual([{ kind: 'fact', text: 'Торгует BTC на 4ч' }])
    expect(res.text).toBe('Понял. Дальше по графику.')
  })

  it('is tolerant to whitespace and case', () => {
    const res = extractRemember('[REMEMBER: Style | Скальпер, без стопов ]')
    expect(res.remembered).toEqual([{ kind: 'style', text: 'Скальпер, без стопов' }])
    expect(res.text).toBe('')
  })

  it('keeps only the first three', () => {
    const tags = [1, 2, 3, 4].map((n) => `[REMEMBER:fact|f${n}]`).join(' ')
    const res = extractRemember(tags)
    expect(res.remembered.map((r) => r.text)).toEqual(['f1', 'f2', 'f3'])
    expect(res.text).toBe('')
  })

  it('drops an unknown kind but still strips the tag', () => {
    const res = extractRemember('a [REMEMBER:secret|x] b')
    expect(res.remembered).toEqual([])
    expect(res.text).toBe('a b')
  })

  it('does not accept knowledge or note kinds from the model', () => {
    expect(extractRemember('[REMEMBER:knowledge|x][REMEMBER:note|y]').remembered).toEqual([])
  })

  it('drops empty text', () => {
    const res = extractRemember('a [REMEMBER:fact|   ] b')
    expect(res.remembered).toEqual([])
    expect(res.text).toBe('a b')
  })

  it('cuts text to 1000 chars', () => {
    const res = extractRemember(`[REMEMBER:lesson|${'x'.repeat(1200)}]`)
    expect(res.remembered[0].text).toHaveLength(1000)
  })

  it('leaves other command tags untouched and collapses blank lines', () => {
    const res = extractRemember('Уровень [DRAW:HORIZONTAL:100:цель]\n\n[REMEMBER:fact|x]\n\nконец')
    expect(res.text).toBe('Уровень [DRAW:HORIZONTAL:100:цель]\n\nконец')
  })
})
