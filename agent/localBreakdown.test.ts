import { describe, expect, it } from 'vitest'
import type { CandleData } from '../types'
import { localBreakdown, localLesson } from './localBreakdown'
import { parseLesson } from './lesson'
import { parseCommands } from './commands'

function candles(n: number, slope: number): CandleData[] {
  return Array.from({ length: n }, (_, i) => {
    const base = 100 + i * slope + Math.sin(i / 3) * 4
    return { time: 1_700_000_000 + i * 3600, open: base, high: base + 2, low: base - 2, close: base + 0.5, volume: 10 }
  })
}

describe('localBreakdown', () => {
  it('needs enough candles', () => {
    expect(localBreakdown(candles(10, 1), 'BTCUSD', '1H')).toBeNull()
  })

  it('draws two labelled levels, one circle and one scenario path that starts at the price', () => {
    const data = candles(120, -0.4)
    const text = localBreakdown(data, 'BTCUSD', '1H')!
    const cmds = parseCommands(text).map((p) => p.command)
    expect(cmds.map((c) => c.type)).toEqual(['HORIZONTAL', 'HORIZONTAL', 'CIRCLE', 'PATH'])
    expect(cmds.every((c) => 'label' in c && c.label)).toBe(true)
    const path = cmds[3]
    expect(path.type === 'PATH' && path.prices[0]).toBeCloseTo(data[data.length - 1].close, 1)
  })

  it('puts resistance above and support below the price', () => {
    const data = candles(120, 0.3)
    const [res, sup] = parseCommands(localBreakdown(data, 'X', '1H')!).map((p) => p.command)
    const price = data[data.length - 1].close
    expect(res.type === 'HORIZONTAL' && res.value).toBeGreaterThan(price)
    expect(sup.type === 'HORIZONTAL' && sup.value).toBeLessThan(price)
  })
})

describe('localLesson', () => {
  it('tells five steps, each drawing one thing, ending with the line that breaks the plan', () => {
    const steps = parseLesson(localLesson(candles(120, -0.4), 'BTCUSD')!)!
    expect(steps).toHaveLength(5)
    expect(steps.map((s) => s.commands[0].command.type)).toEqual(['CIRCLE', 'HORIZONTAL', 'HORIZONTAL', 'PATH', 'HORIZONTAL'])
  })
})
