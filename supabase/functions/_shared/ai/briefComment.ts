// Lilith's two or three lines at the top of the 9:00 morning brief in Telegram.
import type { ChatMessage } from './chain.ts'
import { PERSONA } from './persona.ts'
import type { AlertMemory } from './alertComment.ts'

const TASK = `Утро, 9:00 по Душанбе. Ниже факты: открытые сделки человека и где цена относительно стопов, итог вчерашнего дня, важные новости сегодня (время по Душанбе).
Напиши 2–3 короткие строки, которые уйдут ему в Telegram: что сегодня главное для его позиций, где опасно (новость, стоп близко), и одна фраза про вчера, если там было что сказать (особенно входы против тебя).
Говори конкретно, с цифрами и временем из фактов. Не выдумывай новостей, которых нет в фактах. Без приветствий, без команд в квадратных скобках, без обещаний прибыли.`

const NEWS_TASK = `Через несколько минут выходит важная новость, которая может дёрнуть открытые сделки человека. Ниже факты: новость, его сделки, текущая цена и где стопы.
Напиши 2 короткие строки, которые уйдут ему в Telegram прямо сейчас: чем опасна эта новость для его позиций (шпилька, проскальзывание, стоп слишком близко) и что сделать до выхода цифр: подвинуть стоп, сократить, закрыть или спокойно сидеть, если стоп далеко.
Говори конкретно, с цифрами из фактов. Без приветствий, без команд в квадратных скобках, без обещаний прибыли.`

export function briefCommentMessages(facts: string, memory: AlertMemory, includePersonal: boolean, task: string = TASK): ChatMessage[] {
  const blocks = [PERSONA, task]
  if (memory.knowledge.length) blocks.push(['Твои знания:', ...memory.knowledge.map((k) => `- ${k.text}`)].join('\n'))
  const personal = includePersonal ? [...(memory.style ? [`- (стиль) ${memory.style}`] : []), ...memory.personal.map((m) => `- ${m.text}`)] : []
  if (personal.length) blocks.push(['Что ты знаешь об этом человеке:', ...personal].join('\n'))
  return [{ role: 'system', content: blocks.join('\n\n') }, { role: 'user', content: facts }]
}

export function newsWarningMessages(facts: string, memory: AlertMemory, includePersonal: boolean): ChatMessage[] {
  return briefCommentMessages(facts, memory, includePersonal, NEWS_TASK)
}
