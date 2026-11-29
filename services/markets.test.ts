import { describe, expect, it } from 'vitest'
import { MARKET_SYMBOLS, marketTicker } from './markets'

describe('markets', () => {
  it('maps metals, forex and stocks to Yahoo tickers and leaves crypto to Binance', () => {
    expect(marketTicker('XAUUSD')).toBe('GC=F')
    expect(marketTicker('eurusd')).toBe('EURUSD=X')
    expect(marketTicker('AAPL')).toBe('AAPL')
    expect(marketTicker('BTCUSD')).toBeNull()
  })

  it('has unique symbols', () => {
    const symbols = MARKET_SYMBOLS.map((m) => m.symbol)
    expect(new Set(symbols).size).toBe(symbols.length)
  })
})
