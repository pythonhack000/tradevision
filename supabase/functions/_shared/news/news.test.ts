import { describe, expect, it } from 'vitest'
import { mergeHeadlines, parseFeed } from './rss'
import { affectedBy, eventKey, eventsToWarn, warningHeadline, warningLine } from './warnings'
import { parseFearGreed, parseMood } from './mood'

const RSS = `<rss><channel><item><title><![CDATA[Bitcoin &amp; ETH slide]]></title>
<link><![CDATA[https://example.com/a?x=1]]></link><pubDate>Sun, 29 Nov 2026 13:22:00 +0000</pubDate></item>
<item><title>No date</title><link>https://example.com/b</link></item>
<item><title>Plain http</title><link>http://example.com/c</link><pubDate>Sun, 29 Nov 2026 13:00:00 +0000</pubDate></item>
</channel></rss>`

const ATOM = `<feed><entry><title>BTC to the moon?</title><link href="https://www.reddit.com/r/Bitcoin/x/" />
<updated>2026-11-29T14:00:00+00:00</updated></entry></feed>`

describe('feeds', () => {
  it('reads RSS and Atom items, keeping only dated https links', () => {
    expect(parseFeed(RSS, 'Cointelegraph')).toEqual([
      { title: 'Bitcoin & ETH slide', link: 'https://example.com/a?x=1', source: 'Cointelegraph', at: Date.parse('2026-11-29T13:22:00Z') },
    ])
    expect(parseFeed(ATOM, 'r/Bitcoin')[0]).toMatchObject({ title: 'BTC to the moon?', link: 'https://www.reddit.com/r/Bitcoin/x/' })
  })

  it('merges feeds newest first without the same story twice', () => {
    const a = [{ title: 'Same story!', link: 'https://a', source: 'A', at: 1 }, { title: 'Old', link: 'https://a2', source: 'A', at: 0 }]
    const b = [{ title: 'same story', link: 'https://b', source: 'B', at: 2 }]
    expect(mergeHeadlines([a, b], 5).map((h) => h.source + h.at)).toEqual(['B2', 'A0'])
  })
})

describe('news warning', () => {
  const now = Date.parse('2026-12-04T13:16:00Z')
  const nfp = { at: Date.parse('2026-12-04T13:30:00Z'), currency: 'USD', title: 'Non-Farm Employment Change', impact: 'High' as const }

  it('picks high-impact events inside the next 15 minutes only', () => {
    const events = [nfp, { ...nfp, at: now + 20 * 60_000 }, { ...nfp, impact: 'Medium' as const }, { ...nfp, at: now - 1 }]
    expect(eventsToWarn(events, now)).toEqual([nfp])
    expect(eventKey(nfp)).toBe(`${nfp.at}|USD|Non-Farm Employment Change`)
  })

  it('finds the trades the news moves and says how close their stops are', () => {
    const positions = [{ symbol: 'XAUUSD' }, { symbol: 'EURGBP' }, { symbol: 'BTCUSDT' }]
    expect(affectedBy(nfp, positions).map((p) => p.symbol)).toEqual(['XAUUSD', 'BTCUSDT'])
    expect(warningHeadline(nfp, now)).toBe('Через 14 мин: USD Non-Farm Employment Change')
    expect(warningLine({ symbol: 'XAUUSD', side: 'long', entry: 2600, stop: 2590, price: 2600 })).toMatch(/^XAUUSD лонг: сейчас 2\s600, стоп 2\s590 \(0,4% от цены\)$/)
  })
})

describe('crypto mood', () => {
  it('parses Lilith JSON and drops broken coins', () => {
    const text = 'Вот: {"direction":"down","summary":"Фон хуёвый [REMEMBER:fact|x]","coins":[{"symbol":"btc","direction":"down","why":"ETF оттоки"},{"symbol":"??","direction":"up","why":"x"}]}'
    expect(parseMood(text)).toEqual({ direction: 'down', summary: 'Фон хуёвый', coins: [{ symbol: 'BTC', direction: 'down', why: 'ETF оттоки' }] })
    expect(parseMood('{"direction":"sideways","summary":"x"}')).toBeNull()
    expect(parseMood('no json')).toBeNull()
  })

  it('reads the fear and greed index', () => {
    expect(parseFearGreed({ data: [{ value: '11', value_classification: 'Extreme Fear' }] })).toEqual({ value: 11, label: 'Extreme Fear' })
    expect(parseFearGreed({ data: [] })).toBeNull()
  })
})

describe('news score', () => {
  it('judges a call by where BTC went a day later, under 1% either way is sideways', async () => {
    const { actualDirection, isHit, isCallDue, newsScore, CALL_HORIZON_MS } = await import('./score')
    expect(actualDirection(100, 101.5)).toBe('up')
    expect(actualDirection(100, 98)).toBe('down')
    expect(actualDirection(100, 100.9)).toBe('flat')
    expect(isHit('down', 60000, 58000)).toBe(true)
    expect(isHit('up', 60000, 60300)).toBe(false)
    expect(isCallDue(null, 0)).toBe(true)
    expect(isCallDue(0, 5 * 3600_000)).toBe(false)
    expect(isCallDue(0, 6 * 3600_000)).toBe(true)
    expect(newsScore([{ madeAt: 0, outcome: 'hit' }, { madeAt: 1, outcome: 'miss' }, { madeAt: 10, outcome: null }]))
      .toEqual({ hits: 1, total: 2, nextCheckAt: 10 + CALL_HORIZON_MS })
  })
})
