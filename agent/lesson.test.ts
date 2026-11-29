import { describe, expect, it } from 'vitest'
import { parseLesson, stepDuration } from './lesson'

describe('parseLesson', () => {
  it('splits steps, strips tags and keeps each step\'s commands', () => {
    const steps = parseLesson('Разберём.\n**Шаг 1:** Смотри на этот максимум. [DRAW:CIRCLE:81000:продавили]\nШаг 2) Это сопротивление.\nоно держит три раза [DRAW:HORIZONTAL:76000:сопротивление]')!
    expect(steps.map((s) => s.text)).toEqual(['Смотри на этот максимум.', 'Это сопротивление. оно держит три раза'])
    expect(steps.map((s) => s.commands.map((c) => c.command.type))).toEqual([['CIRCLE'], ['HORIZONTAL']])
  })

  it('is null for a normal reply', () => {
    expect(parseLesson('Уровень 95 000 держит. [DRAW:HORIZONTAL:95000]')).toBeNull()
  })
})

describe('stepDuration', () => {
  it('scales with text length within bounds', () => {
    expect(stepDuration({ text: 'коротко', commands: [] })).toBe(2600)
    expect(stepDuration({ text: 'x'.repeat(80), commands: [] })).toBe(4400)
    expect(stepDuration({ text: 'x'.repeat(500), commands: [] })).toBe(7000)
  })
})
