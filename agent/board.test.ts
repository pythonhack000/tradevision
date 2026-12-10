import { describe, expect, it } from 'vitest'
import type { CandleData } from '../types'
import { boardContext, boardLevels, boardScenario, settleAlerts, tidyBoard, touchesOf } from './board'
import { parseCommands } from './commands'

/** A range between 100 and 120 that ends at 110: walls at the top and the floor. */
const candles: CandleData[] = Array.from({ length: 120 }, (_, i) => {
  const mid = 110 + 9 * Math.sin((i / 119) * Math.PI * 2 * 6)
  return { time: 1_700_000_000 + i * 3600, open: mid - 0.2, high: mid + 1, low: mid - 1, close: mid, volume: 1 }
}) as CandleData[]

const drawn = (text: string) => parseCommands(text).map((c) => c.command)

describe('boardLevels', () => {
  it('finds the wall above and the floor below with their touches', () => {
    const levels = boardLevels(candles)
    const above = levels.filter((l) => l.price > 110)
    const below = levels.filter((l) => l.price < 110)
    expect(above.some((l) => l.price > 118 && l.touches >= 4)).toBe(true)
    expect(below.some((l) => l.price < 102 && l.touches >= 4)).toBe(true)
  })

  it('needs enough candles', () => {
    expect(boardLevels(candles.slice(0, 10))).toEqual([])
    expect(boardContext([], 'ranging')).toBe('')
  })

  it('counts one touch per visit', () => {
    expect(touchesOf(candles, 120).length).toBeLessThanOrEqual(7)
  })
})

describe('tidyBoard', () => {
  it('moves a nearly right line onto the real level', () => {
    const [line] = drawn(tidyBoard('[DRAW:HORIZONTAL:119.2:wall]', candles))
    expect(line).toMatchObject({ type: 'HORIZONTAL', label: expect.stringMatching(/сопротивление|потолок|продают/) })
    expect(line.type === 'HORIZONTAL' && line.value).toBeCloseTo(boardLevels(candles).at(-1)!.price, 1)
  })

  it('drops lines that stand on nothing', () => {
    expect(drawn(tidyBoard('[DRAW:HORIZONTAL:160:moon] [DRAW:CIRCLE:300:what]', candles))).toEqual([])
  })

  it('keeps a path within reach of the price and starts it at the price', () => {
    const path = drawn(tidyBoard('[DRAW:PATH:111:130:170:up]', candles)).find((c) => c.type === 'PATH')!
    const prices = path.type === 'PATH' ? path.prices : []
    expect(prices[0]).toBeCloseTo(candles.at(-1)!.close, 1)
    expect(Math.max(...prices)).toBeLessThan(125)
  })

  it('adds the nearest wall and floor to a forecast that has none', () => {
    const lines = drawn(tidyBoard('[DRAW:PATH:110:119:up]', candles)).filter((c) => c.type === 'HORIZONTAL')
    expect(lines).toHaveLength(2)
  })

  it('draws one line per level however often the model repeats it', () => {
    expect(drawn(tidyBoard('[DRAW:HORIZONTAL:119:a][DRAW:HORIZONTAL:119.4:b]', candles))).toHaveLength(1)
  })

  it('drops a circle that sits on a drawn level', () => {
    const top = boardLevels(candles).at(-1)!.price
    expect(drawn(tidyBoard(`[DRAW:HORIZONTAL:${top}:wall][DRAW:CIRCLE:${top}:here]`, candles)).map((c) => c.type)).not.toContain('CIRCLE')
  })

  it('adds the forecast a breakdown forgot, but not to a single line', () => {
    const [low, high] = [boardLevels(candles)[0].price, boardLevels(candles).at(-1)!.price]
    expect(drawn(tidyBoard(`[DRAW:HORIZONTAL:${low}:a][DRAW:HORIZONTAL:${high}:b]`, candles)).map((c) => c.type)).toContain('PATH')
    expect(drawn(tidyBoard(`[DRAW:HORIZONTAL:${low}:a]`, candles)).map((c) => c.type)).toEqual(['HORIZONTAL'])
  })

  it('leaves the words and the other commands alone', () => {
    expect(tidyBoard('Hi [NOTE:plan] [TF:4H]', candles)).toBe('Hi [NOTE:plan] [TF:4H]')
  })
})

describe('boardScenario', () => {
  it('goes with the trend after a pullback and names what breaks it', () => {
    const down = boardScenario(candles, 'bearish')!
    expect(down.path[1]).toBeGreaterThan(down.path[0])
    expect(down.path[2]).toBeLessThan(down.path[0])
    expect(down).toMatchObject({ breaksAbove: true })
    expect(boardScenario(candles, 'bullish')!.path.at(-1)).toBeGreaterThan(down.path[0])
  })

  it('tells the model each direction in words', () => {
    expect(boardContext(candles, 'bearish')).toMatch(/сначала РАСТЁТ до .* потом ПАДАЕТ до/)
  })
})

describe('settleAlerts', () => {
  const reply = 'Смотри. [ALERT:ABOVE:120:пробой] [ALERT:REMOVE:ALL]'
  it('removes alerts nobody asked for', () => expect(settleAlerts(reply, 'разбери график', 110)).toBe('Смотри.  [ALERT:REMOVE:ALL]'))
  it('keeps them when asked', () => {
    expect(settleAlerts(reply, 'Поставь алерты на эти уровни', 110)).toBe(reply)
    expect(settleAlerts(reply, 'Set alerts on these levels', 110)).toBe(reply)
  })
  it('sets the alert the person asked for when the model refused', () => {
    expect(settleAlerts('Нет.', 'поставь алерт на 120', 110)).toContain('[ALERT:ABOVE:120]')
    expect(settleAlerts('No.', 'alert at 100', 110)).toContain('[ALERT:BELOW:100]')
    expect(settleAlerts('Ок', 'сними алерт 120', 110)).toBe('Ок')
    expect(settleAlerts('Ок', 'алерт на 4h', 110)).toBe('Ок')
  })
})
