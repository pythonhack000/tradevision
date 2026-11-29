import { describe, expect, it } from 'vitest'
import { calendarDays, currenciesFor, fearGreedLabel, newsForEntry, nextImportant, parseNews, untilText } from './news'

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

describe('news for an entry', () => {
  const now = at('2026-12-04T13:10:00Z')
  const news = {
    calendar: [
      { at: at('2026-12-04T13:30:00Z'), currency: 'USD', title: 'Non-Farm Employment Change', impact: 'High' as const },
      { at: at('2026-12-04T09:00:00Z'), currency: 'GBP', title: 'GDP', impact: 'High' as const },
    ],
    crypto: {
      headlines: [], fearGreed: null, score: null, sources: [], updatedAt: now,
      mood: { direction: 'down' as const, summary: 'Фон хуёвый', coins: [{ symbol: 'ETH', direction: 'up' as const, why: 'ETF приток' }] },
    },
  }

  it('finds the next strong release for the symbol and the minutes left', () => {
    const r = newsForEntry(news, 'XAUUSD', 'long', now)
    expect(r.event?.title).toBe('Non-Farm Employment Change')
    expect(r.minutesToEvent).toBe(20)
    expect(r.isAgainstMood).toBe(false)
    expect(newsForEntry(news, 'EURGBP', 'long', now).event).toBeNull()
  })

  it('flags crypto trades against the news flow, per coin when Lilith named it', () => {
    expect(newsForEntry(news, 'BTCUSD', 'long', now).isAgainstMood).toBe(true)
    expect(newsForEntry(news, 'BTCUSD', 'short', now).isAgainstMood).toBe(false)
    const eth = newsForEntry(news, 'ETHUSDT', 'short', now)
    expect(eth.isAgainstMood).toBe(true)
    expect(eth.moodLine).toBe('ETH по новостям вверх: ETF приток')
    expect(newsForEntry(null, 'BTCUSD', 'long', now).event).toBeNull()
  })
})

describe('news score line', () => {
  it('shows the hit rate, or when the first check comes', async () => {
    const { scoreText } = await import('./news')
    expect(scoreText({ hits: 7, total: 12, nextCheckAt: null }, 0)).toBe('По новостям Лилит права 7 из 12 (58%), проверка по BTC через сутки.')
    expect(scoreText({ hits: 0, total: 0, nextCheckAt: 3 * 3600_000 }, 0)).toBe('Счёт только копится: первый вывод проверю по BTC через 3 ч.')
    expect(scoreText(null, 0)).toBeNull()
  })
})
