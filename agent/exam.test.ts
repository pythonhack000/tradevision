import { describe, expect, it } from 'vitest'
import { examPrompt } from './exam'

describe('examPrompt', () => {
  it('sets an exam on the current chart without giving the answer away', () => {
    const p = examPrompt('ETHUSDT', '1H', 3_456.5)
    expect(p).toContain('ETHUSDT')
    expect(p).toContain('1H')
    expect(p).toContain('не подсказывай')
    expect(p).toMatch(/частую ошибку/)
  })

  it('tells Lilith how to grade the answer and save the lesson', () => {
    const p = examPrompt('ETHUSDT', '1H', 3_456.5)
    expect(p).toContain('/10')
    expect(p).toContain('[REMEMBER:lesson|')
  })
})
