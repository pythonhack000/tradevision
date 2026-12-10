import { tr } from '../utils/i18n'
import type { CandleData, DrawingObject, Timeframe } from '../types'
import type { Asset, Ccy } from '../portfolio/data/types'
import { usePortfolio } from '../portfolio/store'
import { sfx, type SfxEvent } from '../portfolio/sound/sfx'
import { formatPrice } from './format'
import type { AgentCommand, AgentIndicator, EraseTarget, SitePlace, SiteSetting } from './commands'
import { applySetting, PLACE_LABEL, SETTING_LABEL, type SiteControls } from './site'
import { useAlerts, type AgentAlert } from './alerts'
import { useJournal } from './journal'
import { atMarketScale } from './priceScale'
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
  /** Moving around the site and changing its settings; absent in tests and tools. */
  site?: SiteControls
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
  | { kind: 'go'; place: SitePlace }
  | { kind: 'set'; key: SiteSetting; value: string }

export type Receipt = { key: string; ok: boolean; label: string; undo?: UndoSpec; undone?: boolean }

type Result = Omit<Receipt, 'key'> & { sound?: SfxEvent }

const fail = (label: string): Result => ({ ok: false, label })

const INDICATOR_LABEL: Record<AgentIndicator, string> = {
  SMA: 'SMA', EMA: 'EMA', RSI: 'RSI', VWAP: 'VWAP', BOLLINGER: tr('Боллинджер'), VOLUMEPROFILE: tr('Профиль объёма'),
}

const FIGURE_LABEL = { FIGURE: tr('Фигура'), TREND: tr('Линия тренда'), FIB: tr('Фибоначчи'), STRUCTURE: tr('Структура') } as const

/** The receipt line for a freshly drawn shape. */
function drawLabel(command: Extract<AgentCommand, { type: 'FIGURE' | 'CALLOUT' | 'TRADE' | 'LINE' | 'TEXT' | 'DOODLE' | 'SIGNAL' }>, drawing: DrawingObject): string {
  switch (command.type) {
    case 'FIGURE': return FIGURE_LABEL[command.figure]
    case 'LINE': return command.hasArrow ? tr('Стрелка') : tr('Линия')
    case 'DOODLE': return tr('Картинка')
    case 'CALLOUT':
    case 'TEXT': return tr('Заметка «{0}»', command.label)
    default: return tr('{0} от {1}, стоп {2}, тейк {3}', drawing.positionSide === 'short' ? tr('Шорт') : tr('Лонг'), formatPrice(drawing.entryPrice ?? 0), formatPrice(drawing.stopLoss ?? 0), formatPrice(drawing.takeProfit ?? 0))
  }
}

function runDraw(command: AgentCommand, host: AgentHost): Result {
  if (!isDrawCommand(command)) return fail(tr('Не рисунок'))
  const drawing = buildDrawing(command, host.candles)
  if (!drawing) return fail(command.type === 'FIGURE' || command.type === 'TRADE' ? tr('Такой фигуры на графике нет') : tr('Нет свечей, нечего рисовать'))
  host.addDrawing(host.symbol, drawing)
  const label =
    command.type === 'HORIZONTAL' ? tr('Уровень {0}', formatPrice(command.value))
    : command.type === 'ZONE' ? tr('Зона {0} {1}–{2}', command.zoneType === 'SUPPLY' ? tr('предложения') : tr('спроса'), formatPrice(command.priceBottom), formatPrice(command.priceTop))
    : command.type === 'TRENDLINE' ? tr('Тренд {0} → {1}', formatPrice(command.startPrice), formatPrice(command.endPrice))
    : command.type === 'PATH' ? tr('Сценарий {0}', command.prices.map(formatPrice).join(' → '))
    : command.type === 'CIRCLE' ? tr('Отметка у {0}', formatPrice(command.price))
    : drawLabel(command, drawing)
  return { ok: true, label, sound: 'chalk', undo: { kind: 'drawings', symbol: host.symbol, ids: [drawing.id] } }
}

const ERASES: Record<Exclude<EraseTarget, 'LAST' | 'ALL'>, readonly DrawingObject['tool'][]> = {
  LEVEL: ['horizontal'], ZONE: ['rectangle'], LINE: ['trendline', 'aiPoly'], PATH: ['aiPath'], CIRCLE: ['aiCircle'], NOTE: ['aiNote', 'text'],
  FIGURE: ['aiLines', 'aiPoly'], FIB: ['fibonacci'], TRADE: ['longPosition', 'shortPosition'], DOODLE: ['aiDoodle'],
}

/** Rubs out one kind of shape, hers or the person's: they asked by name. */
function runErase(what: EraseTarget, host: AgentHost): Result {
  const all = host.drawingsOf(host.symbol)
  const drawings = what === 'ALL' ? [...all] : what === 'LAST' ? all.slice(-1) : all.filter((d) => ERASES[what].includes(d.tool))
  if (!drawings.length) return fail(tr('Стирать нечего'))
  host.removeDrawings(host.symbol, drawings.map((d) => d.id))
  return { ok: true, sound: 'delete', label: tr('Стёрто: {0}', drawings.length), undo: { kind: 'restoreDrawings', symbol: host.symbol, drawings } }
}

/** A level named by its price is this close to it at most. */
const MOVE_WITHIN = 0.03

function runMove(from: number, to: number, host: AgentHost): Result {
  const levels = host.drawingsOf(host.symbol).filter((d) => d.tool === 'horizontal')
  const level = [...levels].sort((a, b) => Math.abs(a.start.price - from) - Math.abs(b.start.price - from))[0]
  if (!level || Math.abs(level.start.price - from) / from > MOVE_WITHIN) return fail(tr('Нет уровня у {0}', formatPrice(from)))
  host.removeDrawings(host.symbol, [level.id])
  host.addDrawing(host.symbol, { ...level, value: to, touches: [], animate: false, start: { ...level.start, price: to }, end: { ...level.end, price: to } })
  return { ok: true, sound: 'chalk', label: tr('Уровень {0} → {1}', formatPrice(level.start.price), formatPrice(to)), undo: { kind: 'restoreDrawings', symbol: host.symbol, drawings: [level] } }
}

const WALLET_PROBLEM: Record<string, string> = {
  unknown_address: tr('Это не похоже на адрес кошелька'),
  duplicate_address: tr('Этот кошелёк уже добавлен'),
}

async function runWallet(command: Extract<AgentCommand, { type: 'WALLET_ADD' | 'WALLET_REFRESH' }>): Promise<Result> {
  const store = usePortfolio.getState()
  if (command.type === 'WALLET_REFRESH') {
    const failed = await store.refreshWallets()
    return failed ? fail(tr('Не ответили кошельки: {0}', failed)) : { ok: true, sound: 'saved', label: tr('Балансы кошельков обновлены') }
  }
  try {
    const wallet = await store.addWallet(command.address, command.name)
    return { ok: true, sound: 'saved', label: tr('Кошелёк добавлен: {0} {1}', wallet.qty, wallet.symbol), undo: { kind: 'asset', id: wallet.id } }
  } catch (error) {
    console.warn('Wallet not added', error)
    return fail(WALLET_PROBLEM[error instanceof Error ? error.message : ''] ?? tr('Блокчейн не ответил, кошелёк не добавлен'))
  }
}

async function runSite(command: Extract<AgentCommand, { type: 'GO' | 'SET' | 'SHOT' }>, host: AgentHost): Promise<Result> {
  if (command.type === 'SET') {
    const value = applySetting(command.key, command.value, host.site)
    return { ok: true, sound: 'toggle', label: `${SETTING_LABEL[command.key]}: ${command.value.toLowerCase()}`, undo: { kind: 'set', key: command.key, value } }
  }
  if (!host.site) return fail(tr('Здесь так не умею'))
  if (command.type === 'SHOT') {
    await host.site.shot()
    return { ok: true, sound: 'saved', label: tr('Снимок графика сохранён') }
  }
  const { place } = host.site
  host.site.go(command.place)
  return { ok: true, sound: 'open', label: PLACE_LABEL[command.place], ...(place === command.place ? {} : { undo: { kind: 'go', place } }) }
}

/** Closer to the price than this share, an alert says nothing new. */
const ALERT_MIN_DISTANCE = 0.001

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
    return fail(tr('Капитал не сохранился: хранилище браузера недоступно'))
  }
}

async function runCapital(command: AgentCommand): Promise<Result> {
  const base = { id: crypto.randomUUID(), updatedAt: Date.now(), note: tr('Добавил ИИ') }
  if (command.type === 'ASSET_CRYPTO') {
    const asset: Asset = { ...base, kind: 'crypto', name: command.symbol, symbol: command.symbol, qty: command.qty, ccy: 'USD' }
    return saveAsset(asset, tr('В капитал: {0} {1}', command.qty, command.symbol))
  }
  if (command.type === 'ASSET_ADD') {
    const asset: Asset = { ...base, kind: command.kind, name: command.name, value: command.value, ccy: command.ccy as Ccy }
    return saveAsset(asset, tr('В капитал: {0}, {1} {2}', command.name, formatPrice(command.value), command.ccy))
  }
  if (command.type === 'ASSET_REMOVE') {
    const asset = findAsset(command.name)
    if (!asset) return fail(tr('В капитале нет «{0}»', command.name))
    try {
      await usePortfolio.getState().removeAsset(asset.id)
      return { ok: true, label: tr('Убрано из капитала: {0}', asset.name), undo: { kind: 'restoreAsset', asset }, sound: 'delete' }
    } catch (error) {
      console.error('Agent could not remove asset', error)
      return fail(tr('Не удалось убрать актив'))
    }
  }
  if (command.type === 'ASSET_SET') {
    const asset = findAsset(command.name)
    if (!asset) return fail(tr('В капитале нет «{0}»', command.name))
    if (asset.kind === 'metals' || (asset.kind === 'crypto' && asset.address)) return fail(tr('«{0}» считается сам, правь в капитале', asset.name))
    const changed: Asset = asset.kind === 'crypto' ? { ...asset, qty: command.value } : { ...asset, value: command.value }
    const result = await saveAsset(changed, tr('{0}: теперь {1}', asset.name, formatPrice(command.value)))
    return result.ok ? { ...result, undo: { kind: 'restoreAsset', asset } } : result
  }
  return fail(tr('Не команда капитала'))
}

async function execute(command: AgentCommand, host: AgentHost): Promise<Result> {
  switch (command.type) {
    case 'HORIZONTAL':
    case 'ZONE':
    case 'TRENDLINE':
    case 'SIGNAL':
    case 'PATH':
    case 'CIRCLE':
    case 'FIGURE':
    case 'CALLOUT':
    case 'TRADE':
    case 'LINE':
    case 'TEXT':
    case 'DOODLE':
      return runDraw(command, host)
    case 'ERASE':
      return runErase(command.what, host)
    case 'MOVE':
      return runMove(command.from, command.to, host)
    case 'GO':
    case 'SET':
    case 'SHOT':
      return runSite(command, host)
    case 'WALLET_ADD':
    case 'WALLET_REFRESH':
      return runWallet(command)
    case 'ALERT': {
      const condition = host.price > 0 ? (command.price > host.price ? 'above' : 'below') : command.condition
      // An alert on the wrong side of the price rings the moment it is set.
      if (host.price > 0 && Math.abs(command.price - host.price) / host.price < ALERT_MIN_DISTANCE) return fail(tr('Цена уже там, алерт не нужен'))
      requestNotifyPermission()
      const alert = useAlerts.getState().add({
        symbol: host.symbol, targetPrice: command.price, condition, source: 'ai',
        note: command.note, basePrice: host.price > 0 ? host.price : undefined,
      })
      return {
        ok: true, sound: 'toggle', undo: { kind: 'alert', id: alert.id },
        label: tr('Алерт {0} {1} {2}', host.symbol, condition === 'above' ? tr('выше') : tr('ниже'), formatPrice(command.price)),
      }
    }
    case 'ALERT_REMOVE': {
      const removed = useAlerts.getState().removeAt(host.symbol, command.price)
      if (removed.length === 0) return fail(tr('Таких алертов нет'))
      return { ok: true, sound: 'delete', label: tr('Снято алертов: {0}', removed.length), undo: { kind: 'restoreAlerts', alerts: removed } }
    }
    case 'NOTE': {
      const note = useJournal.getState().add({
        text: command.text, symbol: host.symbol, timeframe: host.timeframe, price: host.price, source: 'ai',
      })
      return { ok: true, sound: 'note', label: tr('Запись в журнале'), undo: { kind: 'note', id: note.id } }
    }
    case 'SYMBOL': {
      if (command.symbol === host.symbol) return fail(tr('Уже на {0}', command.symbol))
      const previous = host.symbol
      host.setSymbol(command.symbol)
      return { ok: true, sound: 'move', label: tr('Открыт {0}', command.symbol), undo: { kind: 'symbol', symbol: previous } }
    }
    case 'TIMEFRAME': {
      if (command.timeframe === host.timeframe) return fail(tr('Уже {0}', command.timeframe))
      const previous = host.timeframe
      host.setTimeframe(command.timeframe)
      return { ok: true, sound: 'timeframe', label: tr('Таймфрейм {0}', command.timeframe), undo: { kind: 'timeframe', timeframe: previous } }
    }
    case 'INDICATOR': {
      const previous = host.setIndicator(command.indicator, command.enabled)
      return {
        ok: true, sound: 'toggle', undo: { kind: 'indicator', indicator: command.indicator, enabled: previous },
        label: `${INDICATOR_LABEL[command.indicator]} ${command.enabled ? tr('включён') : tr('выключен')}`,
      }
    }
    case 'CLEAR_AI': {
      const drawings = host.drawingsOf(host.symbol).filter((d) => isAiDrawing(d) && !(command.isKeepingMine && d.isMine))
      if (drawings.length === 0) return fail(tr('Рисунков ИИ нет'))
      host.removeDrawings(host.symbol, drawings.map((d) => d.id))
      return { ok: true, sound: 'delete', label: tr('Стёрто рисунков ИИ: {0}', drawings.length), undo: { kind: 'restoreDrawings', symbol: host.symbol, drawings } }
    }
    case 'ASSET_CRYPTO':
    case 'ASSET_ADD':
    case 'ASSET_REMOVE':
    case 'ASSET_SET':
      return runCapital(command)
  }
}

/** Runs one agent command against the page and returns a receipt for the chat. Never throws. */
/** Commands that act on the real present; inside a replay they would fire on live prices or end it. */
const LIVE_ONLY: readonly AgentCommand['type'][] = ['ALERT', 'ALERT_REMOVE', 'ASSET_CRYPTO', 'ASSET_ADD', 'ASSET_REMOVE', 'ASSET_SET', 'WALLET_ADD', 'SYMBOL', 'TIMEFRAME']

export async function runCommand(key: string, command: AgentCommand, host: AgentHost): Promise<Receipt> {
  if (host.isReplay && LIVE_ONLY.includes(command.type)) {
    return { key, ok: false, label: tr('В реплее не выполняю: это действие для живого рынка') }
  }
  try {
    const { sound, ...result } = await execute(atMarketScale(command, host.price), host)
    if (result.ok) sfx.play(sound ?? 'action')
    return { key, ...result }
  } catch (error) {
    console.error('Agent command failed', command, error)
    return { key, ok: false, label: tr('Команда сломалась, подробности в консоли') }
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
      case 'go':
        host.site?.go(undo.place)
        return true
      case 'set':
        applySetting(undo.key, undo.value, host.site)
        return true
    }
  } catch (error) {
    console.error('Undo failed', undo, error)
    return false
  }
}
