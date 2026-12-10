import { tr } from '../utils/i18n'
import type { AgentCommand } from './commands'
import { formatPrice } from './format'
import { PLACE_LABEL, SETTING_LABEL } from './site'

/** Short human label for a command that has not run yet. */
export function describeCommand(c: AgentCommand): string {
  switch (c.type) {
    case 'HORIZONTAL': return tr('Уровень {0}', formatPrice(c.value))
    case 'ZONE': return tr('Зона {0}–{1}', formatPrice(c.priceBottom), formatPrice(c.priceTop))
    case 'TRENDLINE': return tr('Тренд {0} → {1}', formatPrice(c.startPrice), formatPrice(c.endPrice))
    case 'PATH': return tr('Сценарий {0}', c.prices.map(formatPrice).join(' → '))
    case 'CIRCLE': return tr('Отметка у {0}', formatPrice(c.price))
    case 'SIGNAL': return tr('{0} от {1}', c.side === 'long' ? tr('Лонг') : tr('Шорт'), formatPrice(c.entry))
    case 'ALERT': return tr('Алерт {0} {1}{2}', c.condition === 'above' ? tr('выше') : tr('ниже'), formatPrice(c.price), c.note ? `: ${c.note}` : '')
    case 'ALERT_REMOVE': return c.price === 'ALL' ? tr('Снять все алерты') : tr('Снять алерт {0}', formatPrice(c.price))
    case 'NOTE': return tr('В журнал: {0}', c.text.length > 40 ? `${c.text.slice(0, 40)}…` : c.text)
    case 'SYMBOL': return tr('Открыть {0}', c.symbol)
    case 'TIMEFRAME': return tr('Таймфрейм {0}', c.timeframe)
    case 'INDICATOR': return `${c.indicator} ${c.enabled ? tr('вкл') : tr('выкл')}`
    case 'CLEAR_AI': return tr('Стереть рисунки ИИ')
    case 'ASSET_CRYPTO': return tr('В капитал {0} {1}', c.qty, c.symbol)
    case 'ASSET_ADD': return tr('В капитал {0}', c.name)
    case 'ASSET_REMOVE': return tr('Убрать из капитала {0}', c.name)
    case 'ASSET_SET': return tr('{0}: теперь {1}', c.name, formatPrice(c.value))
    case 'FIGURE': return tr('Нарисовать фигуру')
    case 'CALLOUT':
    case 'TEXT': return tr('Заметка «{0}»', c.label)
    case 'TRADE': return c.side === 'long' ? tr('Лонг') : tr('Шорт')
    case 'LINE': return c.hasArrow ? tr('Стрелка') : tr('Линия')
    case 'DOODLE': return tr('Картинка')
    case 'ERASE': return tr('Стереть рисунки')
    case 'MOVE': return tr('Уровень {0} → {1}', formatPrice(c.from), formatPrice(c.to))
    case 'GO': return PLACE_LABEL[c.place]
    case 'SET': return `${SETTING_LABEL[c.key]}: ${c.value.toLowerCase()}`
    case 'SHOT': return tr('Снимок графика')
    case 'WALLET_ADD': return tr('Добавить кошелёк')
    case 'WALLET_REFRESH': return tr('Обновить кошельки')
  }
}
