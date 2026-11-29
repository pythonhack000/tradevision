import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { deleteMemory, startJournalSync } from './memorySync'
import { useJournal } from './journal'

function mockFetch() {
  const fn = vi.fn(async () => new Response(JSON.stringify({ added: 0, removed: 0, pending: 0, deleted: true })))
  vi.stubGlobal('fetch', fn)
  return fn
}

const bodies = (fn: ReturnType<typeof mockFetch>) =>
  fn.mock.calls.map((c) => JSON.parse((c as unknown as [string, RequestInit])[1].body as string))

const add = (text: string) => useJournal.getState().add({ text, symbol: 'BTCUSDT', timeframe: '4H', price: 1, source: 'user' })

describe('journal sync', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useJournal.setState({ notes: [] })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('sends all note ids after the debounce', async () => {
    const fetch = mockFetch()
    const stop = startJournalSync()
    const a = add('план А')
    const b = add('план Б')
    await vi.advanceTimersByTimeAsync(2_000)
    stop()
    const [body] = bodies(fetch)
    expect(body.action).toBe('journal.sync')
    expect(body.notes.map((n: { id: string }) => n.id).sort()).toEqual([a.id, b.id].sort())
    expect(body.notes[0]).toEqual({ id: expect.any(String), text: expect.any(String), symbol: 'BTCUSDT' })
  })

  it('coalesces rapid changes into one call', async () => {
    const fetch = mockFetch()
    const stop = startJournalSync()
    add('1'); add('2'); add('3')
    await vi.advanceTimersByTimeAsync(2_000)
    stop()
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('does not call the server without changes', async () => {
    const fetch = mockFetch()
    const stop = startJournalSync()
    await vi.advanceTimersByTimeAsync(5_000)
    stop()
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('deleteMemory', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('posts memory.delete with the id', async () => {
    const fetch = mockFetch()
    await deleteMemory('3f1c2b9e-1111-4222-8333-944455556666')
    expect(bodies(fetch)[0]).toMatchObject({ action: 'memory.delete', id: '3f1c2b9e-1111-4222-8333-944455556666' })
  })
})
