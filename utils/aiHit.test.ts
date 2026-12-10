import { describe, expect, it } from 'vitest'
import type { DrawingObject } from '../types'
import { hitAi, moveAi } from './aiHit'

const style = { lineColor: '#fff', lineWidth: 2, lineStyle: 0 } as DrawingObject['style']
const shape = (over: Partial<DrawingObject>): DrawingObject => ({
  id: 'ai_1', tool: 'aiPath', start: { time: 0, price: 100 }, end: { time: 100, price: 200 }, style, locked: false, ...over,
} as DrawingObject)
const project = (time: number, price: number) => ({ x: time, y: price })
const path = shape({ points: [{ time: 0, price: 100 }, { time: 50, price: 150 }, { time: 100, price: 200 }] })
const position = shape({ tool: 'longPosition', entryPrice: 100, takeProfit: 160, stopLoss: 80, end: { time: 100, price: 80 } })

describe('hitAi', () => {
  it('catches a forecast by its line and, once selected, by its points', () => {
    expect(hitAi([path], { x: 25, y: 126 }, null, project)).toEqual({ id: 'ai_1', part: 'body' })
    expect(hitAi([path], { x: 51, y: 151 }, 'ai_1', project)).toEqual({ id: 'ai_1', part: 'point', pointIndex: 1 })
    expect(hitAi([path], { x: 25, y: 190 }, null, project)).toBeNull()
  })
  it('catches each line of a trade', () => {
    expect(hitAi([position], { x: 30, y: 161 }, null, project)?.part).toBe('tp')
    expect(hitAi([position], { x: 30, y: 79 }, null, project)?.part).toBe('sl')
  })
})

describe('moveAi', () => {
  it('moves one point of a forecast and leaves the rest', () => {
    const moved = moveAi(path, { part: 'point', pointIndex: 1 }, { time: 50, price: 150 }, { time: 60, price: 170 }, [])
    expect(moved.points).toEqual([{ time: 0, price: 100 }, { time: 60, price: 170 }, { time: 100, price: 200 }])
    expect(moved.isMine).toBe(true)
  })
  it('moves only the target of a trade', () => {
    const moved = moveAi(position, { part: 'tp' }, { time: 0, price: 160 }, { time: 0, price: 170 }, [])
    expect(moved).toMatchObject({ takeProfit: 170 })
    expect(moved.stopLoss).toBeUndefined()
  })
  it('does not change the shape it was given', () => {
    const before = JSON.stringify(path)
    moveAi(path, { part: 'body' }, { time: 0, price: 0 }, { time: 5, price: 5 }, [])
    expect(JSON.stringify(path)).toBe(before)
  })
})
