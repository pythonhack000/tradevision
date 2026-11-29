import { describe, expect, it } from 'vitest'
import { sliceHistory } from './CapitalChart'

const history = [
  { day: '2026-08-01', usd: 1 },
  { day: '2026-11-01', usd: 2 },
  { day: '2026-11-25', usd: 3 },
  { day: '2026-11-29', usd: 4 },
]

describe('sliceHistory', () => {
  it('keeps the snapshots inside the period', () => {
    expect(sliceHistory(history, 7, '2026-11-29').map((s) => s.usd)).toEqual([3, 4])
    expect(sliceHistory(history, 30, '2026-11-29').map((s) => s.usd)).toEqual([2, 3, 4])
  })
  it('keeps everything for the "all" range', () => {
    expect(sliceHistory(history, 0, '2026-11-29')).toHaveLength(4)
  })
})
