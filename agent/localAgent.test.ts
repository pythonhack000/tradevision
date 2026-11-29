import { describe, expect, it } from 'vitest'
import { firstPrice, localAgentReply } from './localAgent'
import { parseCommands } from './commands'

const page = { symbol: 'BTCUSD', price: 95_000 }
const run = (text: string, system = '') => {
  const reply = localAgentReply(text, system, page)
  return reply === null ? null : parseCommands(reply).map((p) => p.command)
}

describe('firstPrice', () => {
  it('reads thousands shorthand and spaced numbers', () => {
    expect(firstPrice('алерт на 100к')).toBe(100_000)
    expect(firstPrice('ниже 92 500')).toBe(92_500)
    expect(firstPrice('0,45')).toBe(0.45)
  })
})

describe('localAgentReply', () => {
  it('writes a journal note with the original casing', () => {
    expect(run('Запиши: жду ретест 94К')).toEqual([{ type: 'NOTE', text: 'жду ретест 94К' }])
  })

  it('sets an above alert when the level is over the price', () => {
    expect(run('поставь алерт на 100к')).toEqual([{ type: 'ALERT', condition: 'above', price: 100_000 }])
  })

  it('honours an explicit "ниже"', () => {
    expect(run('алерт ниже 98000')).toEqual([{ type: 'ALERT', condition: 'below', price: 98_000 }])
  })

  it('switches symbol and timeframe', () => {
    expect(run('открой эфир')).toEqual([{ type: 'SYMBOL', symbol: 'ETHUSD' }])
    expect(run('поставь 4h')).toEqual([{ type: 'TIMEFRAME', timeframe: '4H' }])
  })

  it('adds crypto to capital', () => {
    expect(run('добавь 0.5 btc')).toEqual([{ type: 'ASSET_CRYPTO', symbol: 'BTC', qty: 0.5 }])
  })

  it('reads the capital section from the prompt', () => {
    const reply = localAgentReply('какой у меня капитал', 'КАПИТАЛ:\nИтого: $10\n\nДАЛЬШЕ:\nx', page)
    expect(reply).toContain('Итого: $10')
    expect(reply).not.toContain('ДАЛЬШЕ')
  })

  it('leaves analysis questions to the regular analyzer', () => {
    expect(run('разбери график')).toBeNull()
  })
})
