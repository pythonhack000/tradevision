// Lilith's two-line comment under a Telegram alert: what the hit means for this person's own plan.
import type { ChatMessage } from './chain.ts'
import { PERSONA } from './persona.ts'
import type { MemoryRow } from './prompt.ts'

export type FiredAlertFacts = {
  symbol: string
  condition: string
  target: number
  now: number
  note: string | null
  base: number | null
}

export type AlertMemory = { personal: MemoryRow[]; style: string | null; knowledge: MemoryRow[] }

const COMMENT_MAX = 400

const TASK = `Сработал алерт человека, твой ответ уйдёт ему в Telegram под уведомлением.
Напиши 2 коротких строки: что этот пробой значит по его же плану и что делать сейчас (ждать ретест, где стоп, когда идея отменяется).
Если по памяти видно его типичную ошибку в такой ситуации, ткни в неё. Без приветствий, без команд в квадратных скобках, без обещаний прибыли.`

function personalLines(memory: AlertMemory): string[] {
  return [
    ...(memory.style ? [`- (стиль) ${memory.style}`] : []),
    ...memory.personal.map((m) => `- ${m.text}`),
  ]
}

export function alertCommentMessages(alert: FiredAlertFacts, memory: AlertMemory, includePersonal: boolean): ChatMessage[] {
  const blocks = [PERSONA, TASK]
  if (memory.knowledge.length) blocks.push(['Твои знания:', ...memory.knowledge.map((k) => `- ${k.text}`)].join('\n'))
  const personal = includePersonal ? personalLines(memory) : []
  if (personal.length) blocks.push(['Что ты знаешь об этом человеке:', ...personal].join('\n'))

  const direction = alert.condition === 'above' ? 'пробила вверх' : 'пробила вниз'
  const facts = [
    `${alert.symbol}: цена ${direction} уровень ${alert.target}, сейчас ${alert.now}.`,
    alert.base ? `Когда ставил алерт, цена была ${alert.base}.` : '',
    alert.note ? `Зачем ставил: ${alert.note}` : 'Причину он не записал.',
  ].filter(Boolean).join('\n')

  return [{ role: 'system', content: blocks.join('\n\n') }, { role: 'user', content: facts }]
}

/** Plain text for Telegram: no command tags, at most COMMENT_MAX chars, null when nothing is left. */
export function cleanComment(text: string): string | null {
  const plain = text
    .replace(/\[[A-Z]+:[^\]]*\]/g, '')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
  if (!plain) return null
  if (plain.length <= COMMENT_MAX) return plain
  const cut = plain.slice(0, COMMENT_MAX - 1)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`
}
