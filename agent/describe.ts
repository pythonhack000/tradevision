import type { AgentCommand } from './commands'
import { formatPrice } from './format'

/** Short human label for a command that has not run yet. */
export function describeCommand(c: AgentCommand): string {
  switch (c.type) {
    case 'HORIZONTAL': return `Уровень ${formatPrice(c.value)}`
    case 'ZONE': return `Зона ${formatPrice(c.priceBottom)}–${formatPrice(c.priceTop)}`
    case 'TRENDLINE': return `Тренд ${formatPrice(c.startPrice)} → ${formatPrice(c.endPrice)}`
    case 'PATH': return `Сценарий ${c.prices.map(formatPrice).join(' → ')}`
    case 'CIRCLE': return `Отметка у ${formatPrice(c.price)}`
    case 'SIGNAL': return `${c.side === 'long' ? 'Лонг' : 'Шорт'} от ${formatPrice(c.entry)}`
    case 'ALERT': return `Алерт ${c.condition === 'above' ? 'выше' : 'ниже'} ${formatPrice(c.price)}${c.note ? `: ${c.note}` : ''}`
    case 'ALERT_REMOVE': return c.price === 'ALL' ? 'Снять все алерты' : `Снять алерт ${formatPrice(c.price)}`
    case 'NOTE': return `В журнал: ${c.text.length > 40 ? `${c.text.slice(0, 40)}…` : c.text}`
    case 'SYMBOL': return `Открыть ${c.symbol}`
    case 'TIMEFRAME': return `Таймфрейм ${c.timeframe}`
    case 'INDICATOR': return `${c.indicator} ${c.enabled ? 'вкл' : 'выкл'}`
    case 'CLEAR_AI': return 'Стереть рисунки ИИ'
    case 'ASSET_CRYPTO': return `В капитал ${c.qty} ${c.symbol}`
    case 'ASSET_ADD': return `В капитал ${c.name}`
    case 'ASSET_REMOVE': return `Убрать из капитала ${c.name}`
  }
}
