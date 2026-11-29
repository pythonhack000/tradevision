// Lilith's two or three lines at the top of the 9:00 morning brief in Telegram.
import type { ChatMessage } from './chain.ts'
import { PERSONA } from './persona.ts'
import type { AlertMemory } from './alertComment.ts'

const TASK = `Утро, 9:00 по Душанбе. Ниже факты: открытые сделки человека и где цена относительно стопов, итог вчерашнего дня, важные новости сегодня (время по Душанбе).
Напиши 2–3 короткие строки, которые уйдут ему в Telegram: что сегодня главное для его позиций, где опасно (новость, стоп близко), и одна фраза про вчера, если там было что сказать (особенно входы против тебя).
Говори конкретно, с цифрами и временем из фактов. Не выдумывай новостей, которых нет в фактах. Без приветствий, без команд в квадратных скобках, без обещаний прибыли.`

export function briefCommentMessages(facts: string, memory: AlertMemory, includePersonal: boolean): ChatMessage[] {
  const blocks = [PERSONA, TASK]
  if (memory.knowledge.length) blocks.push(['Твои знания:', ...memory.knowledge.map((k) => `- ${k.text}`)].join('\n'))
  const personal = includePersonal ? [...(memory.style ? [`- (стиль) ${memory.style}`] : []), ...memory.personal.map((m) => `- ${m.text}`)] : []
  if (personal.length) blocks.push(['Что ты знаешь об этом человеке:', ...personal].join('\n'))
  return [{ role: 'system', content: blocks.join('\n\n') }, { role: 'user', content: facts }]
}
