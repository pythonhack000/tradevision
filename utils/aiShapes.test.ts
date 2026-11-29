import { describe, expect, it } from 'vitest'
import { labelAlpha, partialPolyline, polylineLength } from './aiShapes'

const path = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]

describe('partialPolyline', () => {
  it('cuts the path at the given share of its length', () => {
    expect(polylineLength(path)).toBe(20)
    expect(partialPolyline(path, 0.25)).toEqual([{ x: 0, y: 0 }, { x: 5, y: 0 }])
    expect(partialPolyline(path, 0.75)).toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }])
  })

  it('returns the whole path when done and only the start before', () => {
    expect(partialPolyline(path, 1)).toEqual(path)
    expect(partialPolyline(path, 0)).toEqual([{ x: 0, y: 0 }])
  })
})

describe('labelAlpha', () => {
  it('fades labels in during the second half of the stroke', () => {
    expect(labelAlpha(0.3)).toBe(0)
    expect(labelAlpha(0.75)).toBe(0.5)
    expect(labelAlpha(1)).toBe(1)
  })
})
