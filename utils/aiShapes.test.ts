import { describe, expect, it } from 'vitest'
import { labelAlpha, partialPolyline, polylineLength, projectionCone, stackLabels } from './aiShapes'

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

describe('stackLabels', () => {
  it('keeps labels apart by at least the gap, in their original order', () => {
    const ys = stackLabels([100, 105, 300, 102], 22)
    const sorted = [...ys].sort((a, b) => a - b)
    for (let i = 1; i < sorted.length; i += 1) expect(sorted[i] - sorted[i - 1]).toBeGreaterThanOrEqual(22)
    expect(ys[2]).toBe(300)
    expect(ys[0]).toBe(100)
  })

  it('leaves labels that do not touch where they are', () => {
    expect(stackLabels([50, 200], 22)).toEqual([50, 200])
  })
})

describe('projectionCone', () => {
  it('starts as a point at the first waypoint and widens towards the target', () => {
    const cone = projectionCone([{ x: 0, y: 100 }, { x: 50, y: 60 }, { x: 100, y: 20 }], 30)
    expect(cone[0]).toEqual({ x: 0, y: 100 })
    const xs = cone.filter((p) => p.x === 100).map((p) => p.y).sort((a, b) => a - b)
    expect(xs).toEqual([-10, 50])
  })
})
