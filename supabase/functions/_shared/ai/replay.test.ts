import { describe, expect, it } from 'vitest'
import { EXAM_FROM, parseReplayResult } from './replay'

const now = EXAM_FROM + 1_000_000
const ok = { who: 'lilith', symbol: 'BTCUSD', timeframe: '1D', cutTime: EXAM_FROM + 86_400, status: 'hit' }

describe('parseReplayResult', () => {
  it('accepts a finished round cut after the exam date', () => {
    expect(parseReplayResult(ok, now)).toEqual(ok)
  })

  it('refuses rounds the models may remember, future cuts and junk', () => {
    expect(parseReplayResult({ ...ok, cutTime: EXAM_FROM - 1 }, now)).toBeNull()
    expect(parseReplayResult({ ...ok, cutTime: now + 1 }, now)).toBeNull()
    expect(parseReplayResult({ ...ok, who: 'admin' }, now)).toBeNull()
    expect(parseReplayResult({ ...ok, status: 'pending' }, now)).toBeNull()
    expect(parseReplayResult({ ...ok, symbol: 'btc; drop' }, now)).toBeNull()
    expect(parseReplayResult({ ...ok, timeframe: '2H' }, now)).toBeNull()
    expect(parseReplayResult(null, now)).toBeNull()
  })
})
