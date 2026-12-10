import { describe, expect, it } from 'vitest'
import type { CandleData } from '../types'
import { dropSwitches, mendTags, needsFollowUp, onlySwitch, obey } from './obey'

const candles: CandleData[] = Array.from({ length: 120 }, (_, i) => {
  const mid = 110 + 9 * Math.sin((i / 119) * Math.PI * 12)
  return { time: 1_700_000_000 + i * 3600, open: mid - 0.2, high: mid + 1, low: mid - 1, close: mid, volume: 1 }
}) as CandleData[]
const facts = { candles, trend: 'ranging' as const, price: 110 }
const ask = (question: string, reply = 'Отстань.') => obey(reply, question, facts)

describe('obey', () => {
  it.each([
    ['покажи мой капитал', '[GO:CAPITAL]'],
    ['open my wallet', '[GO:CAPITAL]'],
    ['открой новости', '[GO:NEWS]'],
    ['нарисуй треугольник', '[DRAW:FIGURE]'],
    ['draw a channel', '[DRAW:FIGURE]'],
    ['покажи где купить', '[DRAW:TRADE:LONG]'],
    ['where should I sell', '[DRAW:TRADE:SHORT]'],
    ['нарисуй ракету', '[DRAW:DOODLE:rocket]'],
    ['сотри все рисунки', '[ERASE:ALL]'],
    ['скрой суммы', '[SET:PRIVACY:ON]'],
  ])('does what was asked when the reply did not: %s', (question, tag) => {
    expect(ask(question)).toContain(tag)
  })
  it('adds nothing the reply already did', () => {
    expect(ask('покажи капитал', 'Держи [GO:CAPITAL]')).toBe('Держи [GO:CAPITAL]')
  })
  it.each(['как дела', 'не рисуй треугольник', 'что такое треугольник', 'удали все алерты'])('leaves the rest alone: %s', (question) => {
    expect(ask(question)).toBe('Отстань.')
  })
})

describe('mendTags', () => {
  it('repairs tags written almost right and leaves good ones', () => {
    expect(mendTags('[DOODLE:rocket:5:59.98]')).toBe('[DRAW:DOODLE:rocket:5@59.98]')
    expect(mendTags('[DRAW:LINE:-4@10:0@12] [NOTE:запись]')).toBe('[DRAW:LINE:-4@10:0@12] [NOTE:запись]')
  })
})

describe('onlySwitch', () => {
  it('drops words and drawings about the old chart', () => {
    expect(onlySwitch('Золото 49641 [SYMBOL:XAUUSD] [DRAW:FIB]', 'Открываю.')).toBe('Открываю. [SYMBOL:XAUUSD]')
  })
})

describe('needsFollowUp', () => {
  it('is for a switch with work to do on the new chart', () => {
    expect(needsFollowUp('[SYMBOL:XAUUSD]', 'переключи на золото и разбери его')).toBe(true)
    expect(needsFollowUp('[SYMBOL:XAUUSD]', 'переключи на золото')).toBe(false)
    expect(dropSwitches('ок [SYMBOL:XAUUSD]')).toBe('ок ')
  })
})
