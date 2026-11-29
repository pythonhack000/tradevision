import { beforeEach, describe, expect, it } from 'vitest'
import { buildAgentPrompt, buildPersonalContext } from './prompt'
import { useJournal } from './journal'

const page = { symbol: 'BTCUSDT', timeframe: '4H', price: 95_000, drawings: [], indicatorsOn: [] }

describe('agent prompt split', () => {
  beforeEach(() => {
    useJournal.setState({ notes: [] })
    useJournal.getState().add({ text: 'Лонг от 94к, стоп 92к', symbol: 'BTCUSDT', timeframe: '4H', price: 94_000, source: 'user' })
  })

  it('buildAgentPrompt no longer contains the journal or capital', () => {
    const prompt = buildAgentPrompt(page)
    expect(prompt).not.toContain('Лонг от 94к')
    expect(prompt).not.toContain('КАПИТАЛ:')
    expect(prompt).toContain('BTCUSDT')
  })

  it('buildPersonalContext contains the journal and capital sections', () => {
    const personal = buildPersonalContext()
    expect(personal).toContain('Лонг от 94к, стоп 92к')
    expect(personal).toContain('КАПИТАЛ')
  })
})

describe('one chat, no modes', () => {
  it('tells the model to work out lessons, exams, entry checks and trade reviews from plain text', () => {
    const prompt = buildAgentPrompt(page)
    expect(prompt).toContain('Режимов нет')
    expect(prompt).toContain('ЭКЗАМЕН')
    expect(prompt).toContain('ОБУЧЕНИЕ ТРЕЙДИНГУ')
    expect(prompt).toContain('килзоны')
    expect(prompt).toContain('ПРОВЕРКА ВХОДА')
    expect(prompt).toContain('РАЗБОР СДЕЛКИ')
    expect(prompt).toContain('больше 2%')
    expect(prompt).toContain('1.5')
    expect(prompt).toContain('«Пускаю»')
    expect(prompt).toContain('обязательно в конце прогноз [DRAW:PATH')
  })
})
