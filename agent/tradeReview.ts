// "Разбери меня, Лилит": turns one journal note into a full trade review request.
import { formatPrice } from './format'
import type { JournalNote } from './journal'

function move(from: number, to: number): string {
  const pct = ((to - from) / from) * 100
  return `${pct >= 0 ? '+' : '-'}${Math.abs(pct).toFixed(1)}%`
}

export function tradeReviewPrompt(note: JournalNote, currentPrice: number): string {
  const when = new Date(note.createdAt).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  const priceLine = note.price > 0 && currentPrice > 0
    ? `Тогда цена была ${formatPrice(note.price)}, сейчас ${formatPrice(currentPrice)} (${move(note.price, currentPrice)}).`
    : ''
  return [
    `Разбери мою сделку по ${note.symbol} (${note.timeframe}, запись от ${when}): «${note.text}».`,
    priceLine,
    'Оцени по пунктам: вход (по уровню или наугад), стоп (был ли и где должен быть), план (был ли записан заранее и соблюдён), эмоции (FOMO, отыгрыш, страх).',
    'Скажи прямо, что сделано правильно и где я накосячил, и что делать в следующий раз в такой же ситуации. Если нужно, нарисуй уровни.',
    'В конце обязательно сохрани главный вывод: [REMEMBER:conclusion|...]. Если по сделке видно мой стиль, обнови и его: [REMEMBER:style|...].',
  ].filter(Boolean).join('\n')
}
