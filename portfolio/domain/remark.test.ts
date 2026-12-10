import { describe, expect, it } from 'vitest'
import type { Kind } from '../data/types'
import { remark } from './remark'
import { emptyByKind } from './valuation'

const of = (own: Partial<Record<Kind, number>>) => remark({ ...emptyByKind(), ...own })

describe('remark', () => {
  it('speaks about debt first', () => {
    expect(of({ realEstate: 1000, debt: -400 })).toEqual({ what: 'debt', pct: 40 })
  })
  it('notices everything sitting in one place', () => {
    expect(of({ realEstate: 800, crypto: 200 })).toEqual({ what: 'onePlace', kind: 'realEstate', pct: 80 })
  })
  it('notices a pile of cash', () => {
    expect(of({ cash: 900, crypto: 100 })).toEqual({ what: 'allCash', pct: 90 })
  })
  it('notices when nothing can be spent', () => {
    expect(of({ realEstate: 500, vehicle: 450, cash: 50 })).toEqual({ what: 'noCash', pct: 5 })
  })
  it('is calm about a spread-out or empty capital', () => {
    expect(of({ realEstate: 400, crypto: 300, cash: 300 })).toEqual({ what: 'fine' })
    expect(of({})).toEqual({ what: 'fine' })
  })
})
