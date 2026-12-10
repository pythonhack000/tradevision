// "Разбери меня, Лилит": turns one journal note into a full trade review request.
import { LOCALE, tr } from '../utils/i18n'
import { formatPrice } from './format'
import type { JournalNote } from './journal'

function move(from: number, to: number): string {
  const pct = ((to - from) / from) * 100
  return `${pct >= 0 ? '+' : '-'}${Math.abs(pct).toFixed(1)}%`
}

export function tradeReviewPrompt(note: JournalNote, currentPrice: number): string {
  const when = new Date(note.createdAt).toLocaleString(LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  const priceLine = note.price > 0 && currentPrice > 0
    ? tr('Тогда цена была {0}, сейчас {1} ({2}).', formatPrice(note.price), formatPrice(currentPrice), move(note.price, currentPrice))
    : ''
  return [
    tr('Разбери мою сделку по {0} ({1}, запись от {2}): «{3}».', note.symbol, note.timeframe, when, note.text),
    priceLine,
    tr('Оцени по пунктам: вход (по уровню или наугад), стоп (был ли и где должен быть), план (был ли записан заранее и соблюдён), эмоции (FOMO, отыгрыш, страх).'),
    tr('Скажи прямо, что сделано правильно и где я накосячил, и что делать в следующий раз в такой же ситуации. Если нужно, нарисуй уровни.'),
    tr('В конце обязательно сохрани главный вывод: [REMEMBER:conclusion|...]. Если по сделке видно мой стиль, обнови и его: [REMEMBER:style|...].'),
  ].filter(Boolean).join('\n')
}
