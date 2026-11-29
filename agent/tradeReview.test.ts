import { describe, expect, it } from 'vitest'
import { tradeReviewPrompt } from './tradeReview'
import type { JournalNote } from './journal'

const note: JournalNote = {
  id: 'n1', text: 'Лонг от 94к, стоп 92к, зашёл на эмоциях', symbol: 'BTCUSDT', timeframe: '4H',
  price: 94_000, createdAt: Date.UTC(2026, 10, 28, 10, 0), source: 'user',
}

describe('tradeReviewPrompt', () => {
  it('quotes the note with its symbol, timeframe and entry price', () => {
    const prompt = tradeReviewPrompt(note, 96_500)
    expect(prompt).toContain('«Лонг от 94к, стоп 92к, зашёл на эмоциях»')
    expect(prompt).toContain('BTCUSDT')
    expect(prompt).toContain('4H')
    expect(prompt).toMatch(/94[\s ]?000/)
  })

  it('gives the current price and the move since the note', () => {
    expect(tradeReviewPrompt(note, 96_500)).toContain('+2.7%')
    expect(tradeReviewPrompt(note, 92_120)).toContain('-2.0%')
  })

  it('asks to grade entry, stop, plan and emotions and to save the conclusion', () => {
    const prompt = tradeReviewPrompt(note, 96_500)
    for (const word of ['вход', 'стоп', 'план', 'эмоци']) expect(prompt).toContain(word)
    expect(prompt).toContain('[REMEMBER:conclusion|')
  })

  it('skips the move when the note has no price', () => {
    const prompt = tradeReviewPrompt({ ...note, price: 0 }, 96_500)
    expect(prompt).not.toContain('%')
  })
})
