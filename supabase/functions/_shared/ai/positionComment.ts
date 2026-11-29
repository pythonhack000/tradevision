// Lilith's two lines under a closed trade in Telegram: the result against the plan, and the pattern
// when the person keeps entering against her verdict.
import type { ChatMessage } from './chain.ts'
import { PERSONA } from './persona.ts'
import type { AlertMemory } from './alertComment.ts'
import type { ClosedFacts } from '../positions/positions.ts'

const TASK = `Сделка человека закрылась сама по стопу или тейку, твой ответ уйдёт ему в Telegram под уведомлением.
Напиши 2 коротких строки. Если тейк по плану, коротко признай, что сделано правильно. Если стоп, скажи, что стоп это нормальная плата за план, если он был, и что делать дальше.
Если вход был против твоего вердикта, особенно если таких входов за неделю несколько, жёстко ткни в это цифрами. Без приветствий, без команд в квадратных скобках, без обещаний прибыли.`

export function positionCommentMessages(f: ClosedFacts, memory: AlertMemory, includePersonal: boolean): ChatMessage[] {
  const blocks = [PERSONA, TASK]
  if (memory.knowledge.length) blocks.push(['Твои знания:', ...memory.knowledge.map((k) => `- ${k.text}`)].join('\n'))
  const personal = includePersonal ? [...(memory.style ? [`- (стиль) ${memory.style}`] : []), ...memory.personal.map((m) => `- ${m.text}`)] : []
  if (personal.length) blocks.push(['Что ты знаешь об этом человеке:', ...personal].join('\n'))

  const facts = [
    `${f.symbol} ${f.side === 'long' ? 'лонг' : 'шорт'}: вход ${f.entry}, закрыта по ${f.reason === 'take' ? 'тейку' : 'стопу'} ${f.exit}, результат ${f.pnl}$.`,
    f.gate === 'no_go' ? 'Ты говорила «Не пущу», он вошёл всё равно.' : 'Ты пропустила этот вход.',
    f.againstWeek.count > 0 ? `Против твоего вердикта за 7 дней он входил ${f.againstWeek.count} раз, итог этих сделок ${f.againstWeek.pnl}$.` : '',
  ].filter(Boolean).join('\n')

  return [{ role: 'system', content: blocks.join('\n\n') }, { role: 'user', content: facts }]
}
