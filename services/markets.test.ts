import { describe, expect, it } from 'vitest'
import { MARKET_SYMBOLS, marketTicker } from './markets'
import { MARKET_TICKERS } from '../supabase/functions/_shared/market/prices'

describe('markets', () => {
  it('maps metals, forex and stocks to Yahoo tickers and leaves crypto to Binance', () => {
    expect(marketTicker('XAUUSD')).toBe('GC=F')
    expect(marketTicker('eurusd')).toBe('EURUSD=X')
    expect(marketTicker('AAPL')).toBe('AAPL')
    expect(marketTicker('BTCUSD')).toBeNull()
  })

  it('matches the server list the minute checker uses, so server alerts and positions see the same markets', () => {
    expect(Object.fromEntries(MARKET_SYMBOLS.map((m) => [m.symbol, m.ticker]))).toEqual(MARKET_TICKERS)
  })

  it('has unique symbols', () => {
    const symbols = MARKET_SYMBOLS.map((m) => m.symbol)
    expect(new Set(symbols).size).toBe(symbols.length)
  })
})
