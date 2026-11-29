import { describe, expect, it } from 'vitest'
import { currenciesFor, dushanbeDay, dushanbeTime, isQuietMorning, newsFor, openLine, parseCalendar, stopCushion, yesterdayLine } from './brief'

describe('morning brief', () => {
  it('parses the calendar and drops broken rows', () => {
    const events = parseCalendar([
      { title: 'CPI m/m', country: 'USD', date: '2026-12-01T08:30:00-05:00', impact: 'High' },
      { title: 'x', country: 'EUR', date: 'nope', impact: 'High' },
      { title: 'y', country: 'EUR', date: '2026-12-01T08:30:00-05:00', impact: 'Holiday' },
    ])
    expect(events).toEqual([{ at: Date.parse('2026-12-01T13:30:00Z'), currency: 'USD', title: 'CPI m/m', impact: 'High' }])
  })

  it('takes the Dushanbe day around the moment and prints times in Dushanbe', () => {
    const now = Date.parse('2026-12-01T04:00:00Z') // 09:00 in Dushanbe
    const day = dushanbeDay(now)
    expect(day.start).toBe(Date.parse('2026-11-30T19:00:00Z'))
    expect(day.label).toBe('1 декабря')
    expect(dushanbeTime(Date.parse('2026-12-01T13:30:00Z'))).toBe('18:30')
  })

  it('maps symbols to the currencies whose news moves them', () => {
    expect(currenciesFor('EURUSD')).toEqual(['EUR', 'USD'])
    expect(currenciesFor('BTCUSD')).toEqual(['USD'])
    expect(currenciesFor('XAUUSD')).toEqual(['USD'])
  })

  it('keeps only high-impact news of the day for the held currencies', () => {
    const day = dushanbeDay(Date.parse('2026-12-01T04:00:00Z'))
    const events = [
      { at: Date.parse('2026-12-01T13:30:00Z'), currency: 'USD', title: 'CPI', impact: 'High' as const },
      { at: Date.parse('2026-12-01T09:00:00Z'), currency: 'GBP', title: 'GDP', impact: 'High' as const },
      { at: Date.parse('2026-12-01T10:00:00Z'), currency: 'USD', title: 'Minor', impact: 'Low' as const },
      { at: Date.parse('2026-12-02T13:30:00Z'), currency: 'USD', title: 'Tomorrow', impact: 'High' as const },
    ]
    expect(newsFor(events, ['BTCUSD'], day).map((e) => e.title)).toEqual(['CPI'])
    expect(newsFor(events, ['GBPUSD'], day).map((e) => e.title)).toEqual(['GDP', 'CPI'])
  })

  it('measures the cushion left to the stop', () => {
    expect(stopCushion({ symbol: 'BTCUSD', side: 'long', entry: 100, stop: 90, take: 120, price: 95 })).toBe(0.5)
    expect(stopCushion({ symbol: 'BTCUSD', side: 'short', entry: 100, stop: 110, take: 80, price: 90 })).toBe(2)
    expect(openLine({ symbol: 'BTCUSD', side: 'long', entry: 100, stop: 90, take: 120, price: 95 })).toBe('BTCUSD лонг: вход 100, сейчас 95, стоп 90, тейк 120, до стопа 50% запаса')
  })

  it('sums up yesterday, calling out trades against Lilith', () => {
    expect(yesterdayLine({ trades: 3, pnl: -55, against: 2, againstPnl: -80 })).toBe('Вчера закрыто сделок: 3, итог −$55, из них 2 против Лилит (−$80)')
    expect(yesterdayLine({ trades: 0, pnl: 0, against: 0, againstPnl: 0 })).toBeNull()
  })

  it('stays silent when there is nothing to report', () => {
    expect(isQuietMorning(0, { trades: 0, pnl: 0, against: 0, againstPnl: 0 }, 0)).toBe(true)
    expect(isQuietMorning(1, { trades: 0, pnl: 0, against: 0, againstPnl: 0 }, 0)).toBe(false)
  })
})
