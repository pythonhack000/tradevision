import { beforeEach, describe, expect, it } from 'vitest'
import { findTriggered, useAlerts, type AgentAlert } from './alerts'

const alert = (over: Partial<AgentAlert>): AgentAlert => ({
  id: 'a', symbol: 'BTCUSD', targetPrice: 100, condition: 'above', isActive: true, createdAt: 0, source: 'ai', ...over,
})

describe('findTriggered', () => {
  it('fires an above alert when the price jumps through the level between ticks', () => {
    expect(findTriggered([alert({})], 'BTCUSD', 95, 101)).toHaveLength(1)
  })

  it('fires a below alert when the price touches the level', () => {
    expect(findTriggered([alert({ condition: 'below', targetPrice: 90 })], 'BTCUSD', 95, 90)).toHaveLength(1)
  })

  it('ignores other symbols, inactive alerts and levels not reached', () => {
    const list = [alert({ symbol: 'ETHUSD' }), alert({ isActive: false }), alert({ targetPrice: 120 })]
    expect(findTriggered(list, 'BTCUSD', 95, 101)).toEqual([])
  })
})

describe('useAlerts', () => {
  beforeEach(() => useAlerts.setState({ alerts: [] }))

  it('removes alerts near a price on the same symbol only', () => {
    const { add, removeAt } = useAlerts.getState()
    add({ symbol: 'BTCUSD', targetPrice: 100_000, condition: 'above', source: 'ai' })
    add({ symbol: 'BTCUSD', targetPrice: 90_000, condition: 'below', source: 'ai' })
    add({ symbol: 'ETHUSD', targetPrice: 100_000, condition: 'above', source: 'ai' })
    const removed = removeAt('BTCUSD', 100_200)
    expect(removed.map((a) => a.targetPrice)).toEqual([100_000])
    expect(useAlerts.getState().alerts).toHaveLength(2)
  })

  it('marks triggered alerts inactive without deleting them', () => {
    const a = useAlerts.getState().add({ symbol: 'BTCUSD', targetPrice: 1, condition: 'above', source: 'user' })
    useAlerts.getState().markTriggered([a.id])
    expect(useAlerts.getState().alerts[0]).toMatchObject({ isActive: false })
    expect(useAlerts.getState().alerts[0].triggeredAt).toBeTypeOf('number')
  })
})
