import { describe, expect, it } from 'vitest'
import { BRIEF_MIN_GAP_MS, buildBriefing, nearestLevels, type BriefInput } from './briefing'

/** ru-RU separates thousands with a no-break space. */
const norm = (s: string) => s.replace(/\s/g, ' ')
const NOW = new Date('2026-11-28T08:00:00').getTime()

const input = (over: Partial<BriefInput> = {}): BriefInput => ({
  now: NOW,
  last: { at: NOW - 10 * 3600_000, prices: { BTCUSD: 100 }, totalUsd: 1000 },
  symbol: 'BTCUSD',
  price: 110,
  totalUsd: 1050,
  missed: [],
  levels: [],
  notes: [],
  ...over,
})

describe('buildBriefing', () => {
  it('says nothing after a short break', () => {
    expect(buildBriefing(input({ last: { at: NOW - BRIEF_MIN_GAP_MS + 1, prices: { BTCUSD: 1 }, totalUsd: 1 } }))).toBeNull()
  })

  it('reports price move and capital change since the last visit', () => {
    const b = buildBriefing(input())!
    expect(b.title).toBe('Доброе утро. Тебя не было 10 ч.')
    expect(b.lines.map((l) => norm(l.text))).toEqual(['110, +10.0% с прошлого раза', '$1 050, +$50 (+5.0%)'])
  })

  it('puts missed alerts first with how far the price went', () => {
    const alert = { id: 'a', symbol: 'ETHUSD', targetPrice: 3000, condition: 'above' as const, isActive: true, createdAt: 0, source: 'ai' as const }
    const b = buildBriefing(input({ missed: [{ alert, range: { low: 2900, high: 3120 } }] }))!
    expect(norm(b.lines[0].text)).toContain('ETHUSD выше 3 000 сработал')
    expect(norm(b.lines[0].text)).toContain('3 120')
  })

  it('includes a recent plan for this symbol and skips stale ones', () => {
    const fresh = { id: 'n', text: 'жду ретест', symbol: 'BTCUSD', timeframe: '1D', price: 1, createdAt: NOW - 3600_000, source: 'user' as const }
    const stale = { ...fresh, id: 'o', text: 'старьё', createdAt: NOW - 5 * 86400_000 }
    const texts = buildBriefing(input({ notes: [fresh, stale] }))!.lines.map((l) => l.text).join(' ')
    expect(texts).toContain('жду ретест')
    expect(texts).not.toContain('старьё')
  })
})

describe('nearestLevels', () => {
  it('picks the closest level on each side', () => {
    expect(nearestLevels([90, 95, 120, 105], 100)).toEqual({ above: 105, below: 95 })
  })
})
