import { describe, expect, it } from 'vitest'
import { parseCards, collectCards } from './knowledgeCards.ts'

const md = `# Тема

Вступление, которое не карточка.

## risk-one-percent | Риск на сделку
Не рискуй больше 1–2% депозита.

## stop-first | Сначала стоп
Стоп ставится до входа.
`

describe('parseCards', () => {
  it('parses two cards with title joined to body', () => {
    expect(parseCards('a.md', md)).toEqual([
      { id: 'risk-one-percent', text: 'Риск на сделку. Не рискуй больше 1–2% депозита.' },
      { id: 'stop-first', text: 'Сначала стоп. Стоп ставится до входа.' },
    ])
  })

  it('throws on an empty body', () => {
    expect(() => parseCards('a.md', '## empty-card | Пусто\n\n')).toThrow(/empty-card/)
  })

  it('throws on text over 1000 chars', () => {
    expect(() => parseCards('a.md', `## long-card | Длинно\n${'x'.repeat(1000)}`)).toThrow(/long-card/)
  })

  it('throws on a bad id', () => {
    expect(() => parseCards('a.md', '## Bad Id | x\ny')).toThrow(/a\.md/)
  })
})

describe('collectCards', () => {
  it('throws on a duplicate id across files', () => {
    expect(() => collectCards([['a.md', md], ['b.md', md]])).toThrow(/risk-one-percent/)
  })

  it('keeps cards from all files in order', () => {
    const other = '## other-card | Другое\nТекст.'
    expect(collectCards([['a.md', md], ['b.md', other]]).map((c) => c.id)).toEqual(['risk-one-percent', 'stop-first', 'other-card'])
  })
})
