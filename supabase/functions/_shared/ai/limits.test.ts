import { describe, expect, it } from 'vitest'
import { LIMITS, limitVerdict } from './limits.ts'

const row = (day_count: number, minute_count: number) => ({ day_count, minute_count })

describe('limitVerdict', () => {
  it('allows requests at the limits', () => {
    expect(limitVerdict(row(LIMITS.perDay, LIMITS.perMinute), row(LIMITS.globalPerDay, 0))).toBe('ok')
  })

  it('blocks one over the per-minute limit', () => {
    expect(limitVerdict(row(5, LIMITS.perMinute + 1), row(5, 0))).toBe('device_minute')
  })

  it('blocks one over the per-day limit', () => {
    expect(limitVerdict(row(LIMITS.perDay + 1, 1), row(5, 0))).toBe('device_day')
  })

  it('blocks when the whole site is over its daily cap', () => {
    expect(limitVerdict(row(1, 1), row(LIMITS.globalPerDay + 1, 0))).toBe('global_day')
  })

  it('pins the spec values', () => {
    expect(LIMITS).toEqual({ perMinute: 10, perDay: 200, globalPerDay: 3000 })
  })
})
