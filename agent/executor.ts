import type { CandleData, DrawingObject, Timeframe } from '../types'
import type { Asset, Ccy } from '../portfolio/data/types'
import { usePortfolio } from '../portfolio/store'
import { sfx, type SfxEvent } from '../portfolio/sound/sfx'
import { formatPrice } from './format'
import type { AgentCommand, AgentIndicator } from './commands'
import { useAlerts, type AgentAlert } from './alerts'
import { useJournal } from './journal'
import { buildDrawing, isAiDrawing, isDrawCommand } from './drawings'

/** What the agent may touch on the page. App provides it; every field is read fresh per command. */
export type AgentHost = {
  symbol: string
  timeframe: Timeframe
  price: number
  candles: readonly CandleData[]
  drawingsOf: (symbol: string) => readonly DrawingObject[]
  addDrawing: (symbol: string, drawing: DrawingObject) => void
  removeDrawings: (symbol: string, ids: readonly string[]) => void
  restoreDrawings: (symbol: string, drawings: readonly DrawingObject[]) => void
  setSymbol: (symbol: string) => void
  setTimeframe: (timeframe: Timeframe) => void
  /** Returns the previous state so the change can be undone. */
  setIndicator: (indicator: AgentIndicator, enabled: boolean) => boolean
  indicatorsOn: () => string[]
  /** Bar replay is on: the chart shows the past, so nothing may touch real alerts, capital or the symbol. */
  isReplay?: boolean
}

/** Serializable undo instruction, so receipts survive a reload inside the saved chat. */
export type UndoSpec =
  | { kind: 'drawings'; symbol: string; ids: string[] }
  | { kind: 'restoreDrawings'; symbol: string; drawings: DrawingObject[] }
  | { kind: 'alert'; id: string }
  | { kind: 'restoreAlerts'; alerts: AgentAlert[] }
  | { kind: 'note'; id: string }
  | { kind: 'asset'; id: string }
  | { kind: 'restoreAsset'; asset: Asset }
  | { kind: 'symbol'; symbol: string }
  | { kind: 'timeframe'; timeframe: Timeframe }
  | { kind: 'indicator'; indicator: AgentIndicator; enabled: boolean }

export type Receipt = { key: string; ok: boolean; label: string; undo?: UndoSpec; undone?: boolean }

type Result = Omit<Receipt, 'key'> & { sound?: SfxEvent }

const fail = (label: string): Result => ({ ok: false, label })

const INDICATOR_LABEL: Record<AgentIndicator, string> = {
  SMA: 'SMA', EMA: 'EMA', RSI: 'RSI', VWAP: 'VWAP', BOLLINGER: 'Боллинджер', VOLUMEPROFILE: 'Профиль объёма',
}

function runDraw(command: AgentCommand, host: AgentHost): Result {
  if (!isDrawCommand(command)) return fail('Не рисунок')
  const drawing = buildDrawing(command, host.candles)
  if (!drawing) return fail('Нет свечей, нечего рисовать')
  host.addDrawing(host.symbol, drawing)
  const label =
    command.type === 'HORIZONTAL' ? `Уровень ${formatPrice(command.value)}`
    : command.type === 'ZONE' ? `Зона ${command.zoneType === 'SUPPLY' ? 'предложения' : 'спроса'} ${formatPrice(command.priceBottom)}–${formatPrice(command.priceTop)}`
    : command.type === 'TRENDLINE' ? `Тренд ${formatPrice(command.startPrice)} → ${formatPrice(command.endPrice)}`
    : command.type === 'PATH' ? `Сценарий ${command.prices.map(formatPrice).join(' → ')}`
    : command.type === 'CIRCLE' ? `Отметка у ${formatPrice(command.price)}`
    : `${command.side === 'long' ? 'Лонг' : 'Шорт'} от ${formatPrice(command.entry)}, стоп ${formatPrice(command.stopLoss)}, тейк ${formatPrice(command.takeProfit)}`
  return { ok: true, label, sound: 'chalk', undo: { kind: 'drawings', symbol: host.symbol, ids: [drawing.id] } }
}

function requestNotifyPermission() {
  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') void Notification.requestPermission()
  } catch (error) {
    console.warn('Notifications unavailable', error)
  }
}

function findAsset(name: string): Asset | undefined {
  const wanted = name.trim().toLowerCase()
  const assets = usePortfolio.getState().assets
  return (
    assets.find((a) => a.name.trim().toLowerCase() === wanted) ??
    assets.find((a) => a.kind === 'crypto' && a.symbol.toLowerCase() === wanted) ??
    assets.find((a) => a.name.toLowerCase().includes(wanted))
  )
}

async function saveAsset(asset: Asset, label: string): Promise<Result> {
  try {
    const saved = await usePortfolio.getState().saveAsset(asset)
    return { ok: true, label, undo: { kind: 'asset', id: saved.id }, sound: 'saved' }
  } catch (error) {
    console.error('Agent could not save asset', error)
    return fail('Капитал не сохранился: хранилище браузера недоступно')
  }
}

async function runCapital(command: AgentCommand): Promise<Result> {
  const base = { id: crypto.randomUUID(), updatedAt: Date.now(), note: 'Добавил ИИ' }
  if (command.type === 'ASSET_CRYPTO') {
    const asset: Asset = { ...base, kind: 'crypto', name: command.symbol, symbol: command.symbol, qty: command.qty, ccy: 'USD' }
    return saveAsset(asset, `В капитал: ${command.qty} ${command.symbol}`)
  }
  if (command.type === 'ASSET_ADD') {
    const asset: Asset = { ...base, kind: command.kind, name: command.name, value: command.value, ccy: command.ccy as Ccy }
    return saveAsset(asset, `В капитал: ${command.name}, ${formatPrice(command.value)} ${command.ccy}`)
  }
  if (command.type === 'ASSET_REMOVE') {
    const asset = findAsset(command.name)
    if (!asset) return fail(`В капитале нет «${command.name}»`)
    try {
      await usePortfolio.getState().removeAsset(asset.id)
      return { ok: true, label: `Убрано из капитала: ${asset.name}`, undo: { kind: 'restoreAsset', asset }, sound: 'delete' }
    } catch (error) {
      console.error('Agent could not remove asset', error)
      return fail('Не удалось убрать актив')
    }
  }
  return fail('Не команда капитала')
}

async function execute(command: AgentCommand, host: AgentHost): Promise<Result> {
  switch (command.type) {
    case 'HORIZONTAL':
    case 'ZONE':
    case 'TRENDLINE':
    case 'SIGNAL':
    case 'PATH':
    case 'CIRCLE':
      return runDraw(command, host)
    case 'ALERT': {
      requestNotifyPermission()
      const alert = useAlerts.getState().add({
        symbol: host.symbol, targetPrice: command.price, condition: command.condition, source: 'ai',
        note: command.note, basePrice: host.price > 0 ? host.price : undefined,
      })
      return {
        ok: true, sound: 'toggle', undo: { kind: 'alert', id: alert.id },
        label: `Алерт ${host.symbol} ${command.condition === 'above' ? 'выше' : 'ниже'} ${formatPrice(command.price)}`,
      }
    }
    case 'ALERT_REMOVE': {
      const removed = useAlerts.getState().removeAt(host.symbol, command.price)
      if (removed.length === 0) return fail('Таких алертов нет')
      return { ok: true, sound: 'delete', label: `Снято алертов: ${removed.length}`, undo: { kind: 'restoreAlerts', alerts: removed } }
    }
    case 'NOTE': {
      const note = useJournal.getState().add({
        text: command.text, symbol: host.symbol, timeframe: host.timeframe, price: host.price, source: 'ai',
      })
      return { ok: true, sound: 'note', label: 'Запись в журнале', undo: { kind: 'note', id: note.id } }
    }
    case 'SYMBOL': {
      if (command.symbol === host.symbol) return fail(`Уже на ${command.symbol}`)
      const previous = host.symbol
      host.setSymbol(command.symbol)
      return { ok: true, sound: 'move', label: `Открыт ${command.symbol}`, undo: { kind: 'symbol', symbol: previous } }
    }
    case 'TIMEFRAME': {
      if (command.timeframe === host.timeframe) return fail(`Уже ${command.timeframe}`)
      const previous = host.timeframe
      host.setTimeframe(command.timeframe)
      return { ok: true, sound: 'timeframe', label: `Таймфрейм ${command.timeframe}`, undo: { kind: 'timeframe', timeframe: previous } }
    }
    case 'INDICATOR': {
      const previous = host.setIndicator(command.indicator, command.enabled)
      return {
        ok: true, sound: 'toggle', undo: { kind: 'indicator', indicator: command.indicator, enabled: previous },
        label: `${INDICATOR_LABEL[command.indicator]} ${command.enabled ? 'включён' : 'выключен'}`,
      }
    }
    case 'CLEAR_AI': {
      const drawings = host.drawingsOf(host.symbol).filter(isAiDrawing)
      if (drawings.length === 0) return fail('Рисунков ИИ нет')
      host.removeDrawings(host.symbol, drawings.map((d) => d.id))
      return { ok: true, sound: 'delete', label: `Стёрто рисунков ИИ: ${drawings.length}`, undo: { kind: 'restoreDrawings', symbol: host.symbol, drawings } }
    }
    case 'ASSET_CRYPTO':
    case 'ASSET_ADD':
    case 'ASSET_REMOVE':
      return runCapital(command)
  }
}

/** Runs one agent command against the page and returns a receipt for the chat. Never throws. */
/** Commands that act on the real present; inside a replay they would fire on live prices or end it. */
const LIVE_ONLY: readonly AgentCommand['type'][] = ['ALERT', 'ALERT_REMOVE', 'ASSET_CRYPTO', 'ASSET_ADD', 'ASSET_REMOVE', 'SYMBOL', 'TIMEFRAME']

export async function runCommand(key: string, command: AgentCommand, host: AgentHost): Promise<Receipt> {
  if (host.isReplay && LIVE_ONLY.includes(command.type)) {
    return { key, ok: false, label: 'В реплее не выполняю: это действие для живого рынка' }
  }
  try {
    const { sound, ...result } = await execute(command, host)
    if (result.ok) sfx.play(sound ?? 'action')
    return { key, ...result }
  } catch (error) {
    console.error('Agent command failed', command, error)
    return { key, ok: false, label: 'Команда сломалась, подробности в консоли' }
  }
}

/** Reverts a receipt. Returns false when there was nothing left to revert. */
export async function undoReceipt(undo: UndoSpec, host: AgentHost): Promise<boolean> {
  try {
    switch (undo.kind) {
      case 'drawings':
        host.removeDrawings(undo.symbol, undo.ids)
        return true
      case 'restoreDrawings':
        host.restoreDrawings(undo.symbol, undo.drawings)
        return true
      case 'alert':
        useAlerts.getState().remove(undo.id)
        return true
      case 'restoreAlerts':
        undo.alerts.forEach((a) => useAlerts.getState().restore(a))
        return true
      case 'note':
        useJournal.getState().remove(undo.id)
        return true
      case 'asset':
        await usePortfolio.getState().removeAsset(undo.id)
        return true
      case 'restoreAsset':
        await usePortfolio.getState().saveAsset(undo.asset)
        return true
      case 'symbol':
        host.setSymbol(undo.symbol)
        return true
      case 'timeframe':
        host.setTimeframe(undo.timeframe)
        return true
      case 'indicator':
        host.setIndicator(undo.indicator, undo.enabled)
        return true
    }
  } catch (error) {
    console.error('Undo failed', undo, error)
    return false
  }
}
