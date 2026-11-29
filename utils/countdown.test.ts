import { describe, expect, it } from 'vitest'
import { axisCountdown } from './countdown'

describe('axisCountdown', () => {
  it('formats hours, minutes and seconds like the TradingView axis', () => {
    expect(axisCountdown('13h 16m 05s')).toBe('13:16:05')
    expect(axisCountdown('0h 04m 09s')).toBe('04:09')
  })

  it('shows days and hours for long candles', () => {
    expect(axisCountdown('2d 3h 16m 5s')).toBe('2д 03:16')
  })

  it('keeps an already formatted value', () => {
    expect(axisCountdown('00:00')).toBe('00:00')
  })
})
