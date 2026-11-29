import { beforeEach, describe, expect, it } from 'vitest'
import { buildAgentPrompt, buildPersonalContext } from './prompt'
import { useJournal } from './journal'
import { useTrading } from '../portfolio/trading/tradingStore'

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

describe('trading accounts in the personal context', () => {
  it('gives Lilith the balance, win rate and recent trades', () => {
    useTrading.setState({ accounts: [], movements: [] })
    const id = useTrading.getState().addAccount('Мой форекс', 'forex', 1000)
    useTrading.getState().addTrade(id, { symbol: 'eurusd', side: 'long', pnl: 120, note: 'по плану' })
    useTrading.getState().addTrade(id, { symbol: 'GBPUSD', side: 'short', pnl: -40 })
    const personal = buildPersonalContext()
    expect(personal).toMatch(/Мой форекс \(форекс\): баланс \$1\s080/)
    expect(personal).toContain('винрейт 50%')
    expect(personal).toContain('EURUSD лонг +120.00$ (по плану)')
    useTrading.setState({ accounts: [], movements: [] })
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
