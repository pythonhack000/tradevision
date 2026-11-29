import { describe, expect, it } from 'vitest'
import { followUps } from './followUps'
import type { Receipt } from './executor'

const r = (label: string, extra: Partial<Receipt> = {}): Receipt => ({ key: label, ok: true, label, ...extra })

describe('followUps', () => {
  it('offers alerts after levels were drawn', () => {
    expect(followUps([r('Уровень 95 000')], '1H')).toEqual([
      'Поставь алерты на эти уровни', 'Переключись на 4H и сравни', 'Что сломает этот сценарий?',
    ])
  })

  it('offers the journal after a setup and skips alerts already set', () => {
    const out = followUps([r('Лонг от 100'), r('Уровень 1'), r('Алерт BTCUSD выше 1')], '1D')
    expect(out).toEqual(['Запиши этот сетап в журнал', 'Что сломает этот сценарий?'])
  })

  it('asks to draw when the reply did nothing on the page, ignoring undone receipts', () => {
    expect(followUps([r('Уровень 1', { undone: true })], '4H')[0]).toBe('Покажи это на графике')
  })
})
