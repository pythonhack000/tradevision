import { describe, expect, it } from 'vitest'
import { parseChatRequest, parseJournalNotes } from './request.ts'

const user = (content: string) => ({ role: 'user', content })

describe('parseChatRequest', () => {
  it('accepts a normal request and takes the query from the last user message', () => {
    const res = parseChatRequest({ messages: [{ role: 'system', content: 's' }, user('Что с BTC?')], symbol: 'BTCUSDT', personalContext: 'журнал' })
    expect(res).toEqual({
      messages: [{ role: 'system', content: 's' }, { role: 'user', content: 'Что с BTC?' }],
      personalContext: 'журнал', query: 'Что с BTC?', symbol: 'BTCUSDT',
    })
  })

  it('rejects when the last message is not from the user', () => {
    expect(parseChatRequest({ messages: [user('a'), { role: 'assistant', content: 'b' }] })).toBeNull()
  })

  it('rejects over 40 messages', () => {
    expect(parseChatRequest({ messages: Array.from({ length: 41 }, () => user('a')) })).toBeNull()
  })

  it('rejects a total over 60000 chars', () => {
    expect(parseChatRequest({ messages: [user('a'.repeat(19_000)), user('a'.repeat(19_000)), user('a'.repeat(19_000)), user('a'.repeat(4_000))] })).toBeNull()
  })

  it('rejects one message over 20000 chars and unknown roles', () => {
    expect(parseChatRequest({ messages: [user('a'.repeat(20_001))] })).toBeNull()
    expect(parseChatRequest({ messages: [{ role: 'tool', content: 'x' }, user('a')] })).toBeNull()
  })

  it('rejects empty or missing messages', () => {
    expect(parseChatRequest({ messages: [] })).toBeNull()
    expect(parseChatRequest({})).toBeNull()
    expect(parseChatRequest(null)).toBeNull()
  })

  it('defaults personalContext to empty and rejects one over 8000', () => {
    expect(parseChatRequest({ messages: [user('a')] })?.personalContext).toBe('')
    expect(parseChatRequest({ messages: [user('a')], personalContext: 'x'.repeat(8_001) })).toBeNull()
  })

  it('nulls a bad symbol and cuts the query to 2000', () => {
    const res = parseChatRequest({ messages: [user('q'.repeat(3_000))], symbol: 'btc/usd' })
    expect(res?.symbol).toBeNull()
    expect(res?.query).toHaveLength(2_000)
  })
})

describe('parseJournalNotes', () => {
  it('keeps valid notes, cuts text to 1000 and nulls bad symbols', () => {
    const res = parseJournalNotes([{ id: 'n1', text: 'x'.repeat(1200), symbol: 'BTCUSDT' }, { id: 'n2', text: 'план', symbol: 'btc' }])
    expect(res).toEqual([{ id: 'n1', text: 'x'.repeat(1000), symbol: 'BTCUSDT' }, { id: 'n2', text: 'план', symbol: null }])
  })

  it('skips notes with empty text and dedupes ids', () => {
    expect(parseJournalNotes([{ id: 'a', text: '  ' }, { id: 'b', text: 'ok' }, { id: 'b', text: 'dup' }])).toEqual([{ id: 'b', text: 'ok', symbol: null }])
  })

  it('rejects more than 500 notes, non-arrays and bad ids', () => {
    expect(parseJournalNotes(Array.from({ length: 501 }, (_, i) => ({ id: `n${i}`, text: 't' })))).toBeNull()
    expect(parseJournalNotes('x')).toBeNull()
    expect(parseJournalNotes([{ id: 'x'.repeat(101), text: 't' }])).toBeNull()
  })
})
