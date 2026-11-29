import { describe, expect, it } from 'vitest'
import { indexAtTime, timeAtIndex } from './chartTime'

const times = [100, 200, 300, 500]

describe('timeAtIndex / indexAtTime', () => {
  it('interpolates inside a bar instead of snapping to it', () => {
    expect(timeAtIndex(1.25, times)).toBe(225)
    expect(indexAtTime(225, times)).toBeCloseTo(1.25)
  })

  it('handles uneven bar gaps', () => {
    expect(timeAtIndex(2.5, times)).toBe(400)
    expect(indexAtTime(400, times)).toBeCloseTo(2.5)
  })

  it('extrapolates past both ends at the average spacing', () => {
    expect(timeAtIndex(4, times)).toBeCloseTo(633.33, 1)
    expect(timeAtIndex(-1, times)).toBeCloseTo(-33.33, 1)
    expect(indexAtTime(timeAtIndex(5.5, times), times)).toBeCloseTo(5.5)
  })

  it('round-trips across the whole range', () => {
    for (const i of [-2, 0, 0.3, 1.9, 2.7, 3, 7]) expect(indexAtTime(timeAtIndex(i, times), times)).toBeCloseTo(i)
  })
})
