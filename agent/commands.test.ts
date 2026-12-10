import { describe, expect, it } from 'vitest'
import { parseCommands, stripCommands } from './commands'

const types = (text: string) => parseCommands(text).map((p) => p.command)

describe('parseCommands', () => {
  it('reads drawing tags including prices written with commas', () => {
    expect(types('[DRAW:HORIZONTAL:95,000] [DRAW:ZONE:90000:92000:demand] [DRAW:TRENDLINE:1:2]')).toEqual([
      { type: 'HORIZONTAL', value: 95000 },
      { type: 'ZONE', priceTop: 92000, priceBottom: 90000, zoneType: 'DEMAND' },
      { type: 'TRENDLINE', startPrice: 1, endPrice: 2 },
    ])
  })

  it('reads labels on levels, zones and trendlines', () => {
    expect(types('[DRAW:HORIZONTAL:95000:сопротивление: три отказа][DRAW:ZONE:90000:92000:DEMAND:спрос][DRAW:TRENDLINE:1:2:наклон]')).toEqual([
      { type: 'HORIZONTAL', value: 95000, label: 'сопротивление: три отказа' },
      { type: 'ZONE', priceTop: 92000, priceBottom: 90000, zoneType: 'DEMAND', label: 'спрос' },
      { type: 'TRENDLINE', startPrice: 1, endPrice: 2, label: 'наклон' },
    ])
  })

  it('reads a scenario path with an optional label and caps its length', () => {
    expect(types('[DRAW:PATH:60000:58000:62000:ретест и отскок]')).toEqual([
      { type: 'PATH', prices: [60000, 58000, 62000], label: 'ретест и отскок' },
    ])
    expect(types('[DRAW:PATH:1:2:3:4:5:6:7:8]')[0]).toEqual({ type: 'PATH', prices: [1, 2, 3, 4, 5, 6] })
    expect(types('[DRAW:PATH:1:тут]')).toEqual([])
  })

  it('reads a circle around a price', () => {
    expect(types('[DRAW:CIRCLE:56500:снятие ликвидности]')).toEqual([{ type: 'CIRCLE', price: 56500, label: 'снятие ликвидности' }])
  })

  it('accepts a coherent long signal and rejects a stop above entry', () => {
    expect(types('[SIGNAL:LONG:100:95:110]')).toEqual([
      { type: 'SIGNAL', side: 'long', entry: 100, stopLoss: 95, takeProfit: 110 },
    ])
    expect(types('[SIGNAL:LONG:100:105:110]')).toEqual([])
  })

  it('reads alerts and alert removal', () => {
    expect(types('[ALERT:ABOVE:105000][ALERT:BELOW:90000][ALERT:REMOVE:ALL][ALERT:REMOVE:90000]')).toEqual([
      { type: 'ALERT', condition: 'above', price: 105000 },
      { type: 'ALERT', condition: 'below', price: 90000 },
      { type: 'ALERT_REMOVE', price: 'ALL' },
      { type: 'ALERT_REMOVE', price: 90000 },
    ])
  })

  it('keeps the reason after the alert price, colons included', () => {
    expect(types('[ALERT:BELOW:92000:стоп лонга: под 92к план мёртв]')).toEqual([
      { type: 'ALERT', condition: 'below', price: 92000, note: 'стоп лонга: под 92к план мёртв' },
    ])
  })

  it('keeps colons inside a journal note', () => {
    expect(types('[NOTE:План: жду ретест 94к, стоп 92к]')).toEqual([
      { type: 'NOTE', text: 'План: жду ретест 94к, стоп 92к' },
    ])
  })

  it('reads site control tags and ignores unknown values', () => {
    expect(types('[SYMBOL:eth-usd][TF:4h][IND:rsi:on][IND:MACD:on][CLEAR:AI][TF:2D]')).toEqual([
      { type: 'SYMBOL', symbol: 'ETHUSD' },
      { type: 'TIMEFRAME', timeframe: '4H' },
      { type: 'INDICATOR', indicator: 'RSI', enabled: true },
      { type: 'CLEAR_AI' },
    ])
  })

  it('reads capital commands', () => {
    expect(types('[ASSET:CRYPTO:btc:0.5][ASSET:ADD:cash:Наличные:1200:tjs][ASSET:REMOVE:Наличные][ASSET:ADD:yacht:X:1]')).toEqual([
      { type: 'ASSET_CRYPTO', symbol: 'BTC', qty: 0.5 },
      { type: 'ASSET_ADD', kind: 'cash', name: 'Наличные', value: 1200, ccy: 'TJS' },
      { type: 'ASSET_REMOVE', name: 'Наличные' },
    ])
  })

  it('dedupes identical tags so streaming text never runs one twice', () => {
    expect(parseCommands('[DRAW:HORIZONTAL:5] text [DRAW:HORIZONTAL:5]')).toHaveLength(1)
  })
})

describe('stripCommands', () => {
  it('removes tags, legacy tags and a half-typed tag at the end', () => {
    expect(stripCommands('Уровень [DRAW:HORIZONTAL:5] держит. [BACKTEST:macd]\n\n\n\nДальше [ALERT:ABO')).toBe(
      'Уровень  держит. \n\nДальше',
    )
  })
})

describe('stripCommands litter', () => {
  it('closes the gap a tag leaves before a full stop', () => {
    expect(stripCommands('Отскок — [DRAW:CIRCLE:5:тут]. Дальше: [DRAW:HORIZONTAL:6].')).toBe('Отскок. Дальше.')
  })

  it('drops the code fence and comments a model wraps around its tags', () => {
    const reply = 'Going up.\n```\n[DRAW:HORIZONTAL:100:floor] // support\n```\nDone.'
    expect(stripCommands(reply).split(/\n+/)).toEqual(['Going up.', 'Done.'])
  })
})
