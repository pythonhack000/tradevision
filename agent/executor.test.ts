import { beforeEach, describe, expect, it } from 'vitest'
import type { CandleData, DrawingObject, Timeframe } from '../types'
import { runCommand, undoReceipt, type AgentHost } from './executor'
import { useAlerts } from './alerts'
import { useJournal } from './journal'
import { parseCommands } from './commands'

function fakeHost(candleCount = 40) {
  const drawings: Record<string, DrawingObject[]> = {}
  const candles: CandleData[] = Array.from({ length: candleCount }, (_, i) => ({
    time: 1_700_000_000 + i * 60, open: 100, high: 101, low: 99, close: 100, volume: 1,
  }))
  const state = { symbol: 'BTCUSD', timeframe: '1D' as Timeframe, rsi: false }
  const host: AgentHost = {
    get symbol() { return state.symbol },
    get timeframe() { return state.timeframe },
    price: 100,
    candles,
    drawingsOf: (s) => drawings[s] ?? [],
    addDrawing: (s, d) => { drawings[s] = [...(drawings[s] ?? []), d] },
    removeDrawings: (s, ids) => { drawings[s] = (drawings[s] ?? []).filter((d) => !ids.includes(d.id)) },
    restoreDrawings: (s, ds) => { drawings[s] = [...(drawings[s] ?? []), ...ds] },
    setSymbol: (s) => { state.symbol = s },
    setTimeframe: (t) => { state.timeframe = t },
    setIndicator: (_i, on) => { const prev = state.rsi; state.rsi = on; return prev },
    indicatorsOn: () => (state.rsi ? ['RSI'] : []),
  }
  return { host, drawings, state }
}

const first = (tag: string) => parseCommands(tag)[0]

describe('runCommand', () => {
  beforeEach(() => {
    useAlerts.setState({ alerts: [] })
    useJournal.setState({ notes: [] })
  })

  it('in a replay draws as usual but refuses alerts, capital and symbol changes', async () => {
    const { host, drawings, state } = fakeHost()
    const replayHost = Object.assign(host, { isReplay: true })
    const alert = first('[ALERT:BELOW:90:пробой]')
    const refused = await runCommand(alert.key, alert.command, replayHost)
    expect(refused.ok).toBe(false)
    expect(useAlerts.getState().alerts).toHaveLength(0)
    const sym = first('[SYMBOL:ETHUSD]')
    expect((await runCommand(sym.key, sym.command, replayHost)).ok).toBe(false)
    expect(state.symbol).toBe('BTCUSD')
    const level = first('[DRAW:HORIZONTAL:105]')
    expect((await runCommand(level.key, level.command, replayHost)).ok).toBe(true)
    expect(drawings.BTCUSD).toHaveLength(1)
  })

  it('draws a level and undo removes exactly that drawing', async () => {
    const { host, drawings } = fakeHost()
    const p = first('[DRAW:HORIZONTAL:105]')
    const receipt = await runCommand(p.key, p.command, host)
    expect(receipt).toMatchObject({ ok: true, label: 'Уровень 105' })
    expect(drawings.BTCUSD).toHaveLength(1)
    await undoReceipt(receipt.undo!, host)
    expect(drawings.BTCUSD).toHaveLength(0)
  })

  it('fails politely when the chart has no candles yet', async () => {
    const { host } = fakeHost(2)
    const p = first('[SIGNAL:LONG:100:95:110]')
    expect(await runCommand(p.key, p.command, host)).toMatchObject({ ok: false })
  })

  it('creates an alert on the open symbol and undo deletes it', async () => {
    const { host } = fakeHost()
    const p = first('[ALERT:ABOVE:120]')
    const receipt = await runCommand(p.key, p.command, host)
    expect(useAlerts.getState().alerts).toMatchObject([{ symbol: 'BTCUSD', targetPrice: 120, condition: 'above' }])
    await undoReceipt(receipt.undo!, host)
    expect(useAlerts.getState().alerts).toEqual([])
  })

  it('writes a journal note stamped with symbol and price', async () => {
    const { host } = fakeHost()
    const p = first('[NOTE:жду ретест]')
    await runCommand(p.key, p.command, host)
    expect(useJournal.getState().notes[0]).toMatchObject({ text: 'жду ретест', symbol: 'BTCUSD', price: 100, source: 'ai' })
  })

  it('switches symbol and undo goes back', async () => {
    const { host, state } = fakeHost()
    const p = first('[SYMBOL:ETHUSD]')
    const receipt = await runCommand(p.key, p.command, host)
    expect(state.symbol).toBe('ETHUSD')
    await undoReceipt(receipt.undo!, host)
    expect(state.symbol).toBe('BTCUSD')
  })

  it('clears only AI drawings and can restore them', async () => {
    const { host, drawings } = fakeHost()
    drawings.BTCUSD = [{ id: 'user_1', tool: 'horizontal', start: { time: 1, price: 1 }, end: { time: 2, price: 1 }, style: {} as DrawingObject['style'] }]
    const line = first('[DRAW:HORIZONTAL:105]')
    await runCommand(line.key, line.command, host)
    const clear = first('[CLEAR:AI]')
    const receipt = await runCommand(clear.key, clear.command, host)
    expect(drawings.BTCUSD.map((d) => d.id)).toEqual(['user_1'])
    await undoReceipt(receipt.undo!, host)
    expect(drawings.BTCUSD).toHaveLength(2)
  })
})
