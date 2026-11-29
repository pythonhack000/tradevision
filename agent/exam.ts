// Exam mode: Lilith sets a task on the live chart around the person's most common mistake, then grades it.
import { formatPrice } from './format'

export function examPrompt(symbol: string, timeframe: string, price: number): string {
  return [
    `Устрой мне экзамен на текущем графике ${symbol} ${timeframe}, цена ${formatPrice(price)}.`,
    'Возьми из памяти мою самую частую ошибку (если памяти мало, типичную ошибку новичка) и построй задачку именно на ней.',
    'Спроси: где бы я вошёл, где стоп, где тейк, какой размер позиции при риске 1% и почему. Можешь отметить на графике одну ключевую свечу или зону.',
    'Ответ не подсказывай и уровни за меня не рисуй. Жди, пока я отвечу.',
    'Когда отвечу: поставь оценку X/10, разнеси ошибки, покажи правильный вариант на графике и сохрани урок: [REMEMBER:lesson|...].',
  ].join('\n')
}
