import { describe, expect, it } from 'vitest'
import { calendarDays, currenciesFor, fearGreedLabel, nextImportant, parseNews, untilText } from './news'

const at = (iso: string) => Date.parse(iso)

describe('news screen data', () => {
  it('drops malformed calendar rows and non-https headlines', () => {
    const news = parseNews({
      calendar: [{ at: 1, currency: 'USD', title: 'CPI', impact: 'High' }, { at: 'x', currency: 'USD', title: 'bad', impact: 'High' }],
      crypto: { headlines: [{ title: 'ok', link: 'https://a', source: 'A', at: 1 }, { title: 'js', link: 'javascript:alert(1)', source: 'B', at: 1 }], fearGreed: null, mood: null, sources: ['A'], updatedAt: 5 },
    })
    expect(news.calendar.map((e) => e.title)).toEqual(['CPI'])
    expect(news.crypto?.headlines.map((h) => h.title)).toEqual(['ok'])
    expect(parseNews(null)).toEqual({ calendar: [], crypto: null })
  })

  it('groups the week by day and can keep only the important events', () => {
    const events = [
      { at: at('2026-12-01T13:30:00'), currency: 'USD', title: 'CPI', impact: 'High' as const },
      { at: at('2026-12-01T09:00:00'), currency: 'EUR', title: 'PMI', impact: 'Medium' as const },
      { at: at('2026-12-02T10:00:00'), currency: 'GBP', title: 'GDP', impact: 'High' as const },
    ]
    expect(calendarDays(events, false).map((d) => d.events.map((e) => e.title))).toEqual([['PMI', 'CPI'], ['GDP']])
    expect(calendarDays(events, true).map((d) => d.events.map((e) => e.title))).toEqual([['CPI'], ['GDP']])
    expect(nextImportant(events, at('2026-12-01T14:00:00'))?.title).toBe('GDP')
  })

  it('says how long until an event and translates the fear index', () => {
    const now = at('2026-12-01T10:00:00')
    expect(untilText(now + 7 * 60_000, now)).toBe('через 7 мин')
    expect(untilText(now + 135 * 60_000, now)).toBe('через 2 ч 15 мин')
    expect(untilText(now + 50 * 3600_000, now)).toBe('через 2 д')
    expect(fearGreedLabel('Extreme Fear')).toBe('дикий страх')
    expect(currenciesFor('GBPJPY')).toEqual(['GBP', 'JPY'])
  })
})
