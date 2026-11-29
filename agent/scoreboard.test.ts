import { describe, expect, it } from 'vitest'
import { EXAM_FROM, isExamCut, score, scoreLine } from './scoreboard'

const stats = {
  mine: [
    { who: 'student' as const, timeframe: '1D', hits: 3, total: 5 },
    { who: 'lilith' as const, timeframe: '1D', hits: 4, total: 5 },
  ],
  lilithAll: [{ who: 'lilith' as const, timeframe: '1D', hits: 93, total: 150 }],
}

describe('scoreboard', () => {
  it('scores only rounds cut after the exam date', () => {
    expect(isExamCut(EXAM_FROM)).toBe(true)
    expect(isExamCut(EXAM_FROM - 1)).toBe(false)
  })

  it('computes hit rate per who and timeframe', () => {
    expect(score(stats.mine, 'student', '1D')).toEqual({ hits: 3, total: 5, pct: 60 })
    expect(score(stats.mine, 'student', '4H')).toEqual({ hits: 0, total: 0, pct: null })
  })

  it('writes the student against Lilith and her public record', () => {
    expect(scoreLine(stats, '1D')).toBe('Счёт на 1D: ты 3/5 (60%) · Лилит 4/5 (80%) · Лилит у всех 62% из 150')
    expect(scoreLine(stats, '4H')).toBeNull()
    expect(scoreLine(null, '1D')).toBeNull()
  })
})
