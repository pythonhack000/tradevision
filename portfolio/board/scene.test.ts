import { KINDS, type Kind } from '../data/types'
import { chalkLine, chalkShade, doodle } from './doodles'
import { boardWidth, MIN_SLOT, ownedKinds, ridge, sliceHistory, standUp } from './scene'

const worth = (some: Partial<Record<Kind, number>>) =>
  ({ ...Object.fromEntries(KINDS.map((k) => [k, 0])), ...some }) as Record<Kind, number>

describe('board scene', () => {
  it('stands the biggest kind first and debts last, skipping what is not owned', () => {
    expect(ownedKinds(worth({ cash: 10, debt: -500, metals: 90 }))).toEqual(['metals', 'cash', 'debt'])
  })
  it('draws what is worth more bigger and keeps everything on the board', () => {
    const [big, small] = standUp(worth({ realEstate: 100_000, cash: 100 }), 1000)
    expect(big.size).toBeGreaterThan(small.size)
    expect(big.x).toBeGreaterThan(0)
    expect(small.x).toBeLessThan(1000)
  })
  it('gives nothing to stand for an empty portfolio', () => expect(standUp(worth({}), 800)).toEqual([]))
  it('grows wider than a phone when there are many kinds', () => expect(boardWidth(8, 360)).toBe(8 * MIN_SLOT))
  it('puts the highest value at the top of the ridge', () => {
    const [low, high] = ridge([100, 200], 50, 10, 90)
    expect(high).toEqual({ x: 50, y: 10 })
    expect(low).toEqual({ x: 0, y: 90 })
  })
  it('does not turn a tiny wiggle into a mountain', () => {
    const [a, b] = ridge([10_000, 10_010], 50, 0, 100)
    expect(Math.abs(a.y - b.y)).toBeLessThan(5)
  })
  it('needs two days for a ridge', () => expect(ridge([5], 50, 0, 100)).toEqual([]))
  it('keeps only the chosen period, or everything for zero', () => {
    const days = [{ day: '2026-10-01' }, { day: '2026-12-01' }, { day: '2026-12-09' }]
    expect(sliceHistory(days, 7, '2026-12-10')).toEqual([{ day: '2026-12-09' }])
    expect(sliceHistory(days, 0, '2026-12-10')).toHaveLength(3)
  })
})

describe('doodles', () => {
  it.each(KINDS)('has a chalk drawing for %s', (kind) => {
    const strokes = doodle(kind)
    expect(strokes.some((s) => !s.isBody && s.d.length > 0)).toBe(true)
  })
  it('draws the ridge and its shading only when there is a line', () => {
    expect(chalkLine([[0, 0]])).toBe('')
    expect(chalkLine([[0, 0], [10, 10]])).toMatch(/^M/)
    expect(chalkShade([[0, 0], [60, 10], [120, 5]], 80)).toMatch(/^M/)
  })
})
