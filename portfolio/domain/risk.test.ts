import { heatLevel } from './heat'
import { whatIf } from './whatif'
import { emptyByKind } from './valuation'

const calm = { leverage: 0, marginUsage: 0, maxPositionShare: 0, dailyLossPct: 0 }

describe('heatLevel', () => {
  it('all zero is 0', () => expect(heatLevel(calm)).toBe(0))
  it('margin usage 0.8 is 5', () => expect(heatLevel({ ...calm, marginUsage: 0.8 })).toBe(5))
  it('leverage 5 is 3', () => expect(heatLevel({ ...calm, leverage: 5 })).toBe(3))
  it('takes the max factor', () => expect(heatLevel({ ...calm, leverage: 2, dailyLossPct: 0.04 })).toBe(4))
})

describe('whatIf', () => {
  it('crypto 31% to 40% case', () => {
    const current = { ...emptyByKind(), crypto: 31_000, metals: 69_000 }
    const deltaUsd = (0.4 * 100_000 - 31_000) / 0.6
    const r = whatIf(current, { kind: 'crypto', deltaUsd })
    expect(r.shift.kind).toBe('crypto')
    expect(r.shift.fromPct).toBeCloseTo(0.31)
    expect(r.shift.toPct).toBeCloseTo(0.4)
    expect(r.before.crypto).toBeCloseTo(0.31)
  })
  it('empty portfolio gives share 1 for that kind and no NaN', () => {
    const r = whatIf(emptyByKind(), { kind: 'metals', deltaUsd: 500 })
    expect(r.after.metals).toBe(1)
    expect(r.shift.fromPct).toBe(0)
    expect(Object.values(r.before).some(Number.isNaN)).toBe(false)
  })
  it('does not mutate the input', () => {
    const current = { ...emptyByKind(), crypto: 10 }
    const copy = { ...current }
    whatIf(current, { kind: 'crypto', deltaUsd: 5 })
    expect(current).toEqual(copy)
  })
})

import { liquidConcentration } from './heat'

describe('liquidConcentration', () => {
  it('ignores real estate and physical gold', () => {
    expect(liquidConcentration([{ kind: 'realEstate', usd: 97_000 }, { kind: 'metals', usd: 25_000 }])).toBe(0)
  })
  it('is the largest liquid position over liquid total', () => {
    expect(liquidConcentration([{ kind: 'crypto', usd: 30 }, { kind: 'cash', usd: 70 }, { kind: 'realEstate', usd: 1000 }])).toBeCloseTo(0.7)
  })
})
