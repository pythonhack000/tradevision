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
