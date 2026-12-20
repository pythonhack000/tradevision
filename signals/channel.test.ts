import { describe, expect, it } from 'vitest'
import { readAnything, readExport } from './channel'

const CALL = 'BTCUSDT LONG entry 100 target 110 stop 90'
const message = (id: number, text: unknown, extra = {}) => ({ id, type: 'message', date: '2026-11-01T10:00:00', date_unixtime: '1793527200', text, ...extra })
const exported = (type: string, messages: unknown[]) => JSON.stringify({ name: 'VIP', type, messages })

describe('readExport', () => {
  it('joins formatted text and keeps the date and the edit', () => {
    const channel = readExport(exported('public_channel', [message(5, ['BTCUSDT ', { type: 'bold', text: 'LONG' }, ' entry 100 target 110 stop 90'], { edited_unixtime: '1793530000' })]))
    expect(channel.calls).toMatchObject([{ id: 5, coin: 'BTC', at: 1793527200, editedAt: 1793530000 }])
  })

  it('counts the holes in a channel numbering, service lines included', () => {
    const channel = readExport(exported('private_channel', [message(10, CALL), { id: 11, type: 'service' }, message(15, CALL)]))
    expect(channel.missing).toBe(3)
  })

  it('does not count holes where ids are shared between chats', () => {
    expect(readExport(exported('private_group', [message(10, CALL), message(900, CALL)])).missing).toBeNull()
  })

  it('refuses other JSON', () => {
    expect(() => readExport('{"a":1}')).toThrow('Not a Telegram chat export')
  })
})

describe('readAnything', () => {
  it('splits messages copied from Telegram and dates them', () => {
    const channel = readAnything(`VIP Signals, [01.11.2026 14:03]\n${CALL}\n\nVIP Signals, [02.11.2026 09:30]\nETHUSDT SHORT entry 50 target 45 stop 55`)
    expect(channel.calls.map((c) => [c.coin, c.at])).toEqual([
      ['BTC', new Date(2026, 10, 1, 14, 3).getTime() / 1000], ['ETH', new Date(2026, 10, 2, 9, 30).getTime() / 1000],
    ])
  })

  it('reads the American copy format', () => {
    expect(readAnything(`[11/2/2026 2:03 PM] VIP:\n${CALL}`).calls[0].at).toBe(new Date(2026, 10, 2, 14, 3).getTime() / 1000)
  })

  it('leaves a typed call undated', () => {
    expect(readAnything(CALL).calls).toMatchObject([{ coin: 'BTC', at: null }])
  })
})
