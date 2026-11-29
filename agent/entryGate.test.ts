import { describe, expect, it } from 'vitest'
import { gateVerdict, type GateAnswers } from './entryGate'

const good: GateAnswers = {
  side: 'long', entry: 100, stop: 95, take: 115, deposit: 1000, positionUsd: 200,
  hasWrittenPlan: true, isAfterRecentLoss: false, isWithTrend: true,
}

describe('gateVerdict', () => {
  it('lets a planned trade with a stop and 1% risk through', () => {
    const v = gateVerdict(good)
    expect(v.verdict).toBe('go')
    expect(v.blocks).toEqual([])
    expect(v.riskUsd).toBeCloseTo(10)
    expect(v.riskPct).toBeCloseTo(1)
    expect(v.rewardRisk).toBeCloseTo(3)
  })

  it('blocks without a written plan', () => {
    expect(gateVerdict({ ...good, hasWrittenPlan: false }).blocks).toContain('no_plan')
  })

  it('blocks a stop on the wrong side or missing', () => {
    expect(gateVerdict({ ...good, stop: 105 }).blocks).toContain('bad_stop')
    expect(gateVerdict({ ...good, side: 'short', stop: 95 }).blocks).toContain('bad_stop')
    expect(gateVerdict({ ...good, stop: 0 }).blocks).toContain('bad_stop')
  })

  it('blocks risk above 2% of the deposit', () => {
    const v = gateVerdict({ ...good, positionUsd: 500 })
    expect(v.riskPct).toBeCloseTo(2.5)
    expect(v.blocks).toContain('too_much_risk')
    expect(gateVerdict({ ...good, positionUsd: 400 }).blocks).not.toContain('too_much_risk')
  })

  it('blocks right after a loss (revenge)', () => {
    expect(gateVerdict({ ...good, isAfterRecentLoss: true }).blocks).toContain('revenge')
  })

  it('only warns on counter-trend and a weak reward/risk', () => {
    const v = gateVerdict({ ...good, isWithTrend: false, take: 104 })
    expect(v.verdict).toBe('go')
    expect(v.warnings).toEqual(['counter_trend', 'weak_reward'])
  })

  it('works for shorts', () => {
    const v = gateVerdict({ ...good, side: 'short', entry: 100, stop: 104, take: 88, positionUsd: 250 })
    expect(v.verdict).toBe('go')
    expect(v.riskUsd).toBeCloseTo(10)
    expect(v.rewardRisk).toBeCloseTo(3)
  })

  it('blocks nonsense numbers instead of dividing by zero', () => {
    expect(gateVerdict({ ...good, deposit: 0 }).blocks).toContain('bad_numbers')
    expect(gateVerdict({ ...good, entry: Number.NaN }).blocks).toContain('bad_numbers')
  })
})

describe('gateVerdict and the news', () => {
  it('blocks an entry 30 minutes or less before high-impact news', () => {
    expect(gateVerdict({ ...good, minutesToNews: 18 }).blocks).toContain('news_soon')
    expect(gateVerdict({ ...good, minutesToNews: 30 }).verdict).toBe('no_go')
  })

  it('only warns when the news is later today or the news flow is against the trade', () => {
    const v = gateVerdict({ ...good, minutesToNews: 120, isAgainstNews: true })
    expect(v.verdict).toBe('go')
    expect(v.warnings).toEqual(expect.arrayContaining(['news_today', 'against_news']))
    expect(gateVerdict(good).warnings).toEqual([])
  })
})
