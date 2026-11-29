// Adds what the AI knows (knowledge base) and, for trusted providers, what it knows about the person.
import type { ChatMessage } from './chain.ts'
import type { MemoryKind } from './remember.ts'
import { PERSONA } from './persona.ts'

export type MemoryRow = { kind: MemoryKind; text: string; symbol: string | null }

export type PromptInput = {
  messages: ChatMessage[]
  personalContext: string
  personal: MemoryRow[]
  style: string | null
  knowledge: MemoryRow[]
  /** False for providers that may train on prompts: nothing personal goes to them. */
  includePersonal: boolean
}

const KIND_LABEL: Record<MemoryKind, string> = {
  note: 'заметка из журнала',
  fact: 'факт',
  conclusion: 'вывод',
  lesson: 'урок',
  style: 'стиль',
  knowledge: 'знание',
}

const REMEMBER_RULES = `ПАМЯТЬ. Ты можешь сохранить важное о человеке, написав тег прямо в ответе (сайт его скроет):
[REMEMBER:fact|...] устойчивый факт о человеке: что торгует, депозит в общих словах, цели, слабые места
[REMEMBER:conclusion|...] вывод после разбора сделки или ситуации: что сработало, что нет и почему
[REMEMBER:lesson|...] то, что человек понял и усвоил
[REMEMBER:style|...] его манера торговли целиком (заменяет прошлую запись стиля)
Не больше 3 тегов за ответ, одна мысль в теге, до 1000 символов. Сохраняй только то, что пригодится через неделю.
Никогда не сохраняй ключи, пароли, адреса кошельков и точные суммы на счетах.`

function row(m: MemoryRow): string {
  return `- (${KIND_LABEL[m.kind]}${m.symbol ? `, ${m.symbol}` : ''}) ${m.text}`
}

function personalBlock(input: PromptInput): string | null {
  const lines = [
    ...(input.style ? [`- (стиль) ${input.style}`] : []),
    ...input.personal.map(row),
  ]
  const context = input.personalContext.trim()
  if (!lines.length && !context) return null
  return ['Что ты знаешь об этом человеке:', ...lines, ...(context ? ['', context] : [])].join('\n')
}

/**
 * Option "a" (default): personal memory goes to every provider. Set the AI_PERSONAL_SHARING secret to
 * "trusted_only" (option "b") to keep it from providers whose free tier may train on prompts.
 */
export function includePersonalFor(provider: { trainsOnData: boolean; isPublic?: boolean }, mode: string | undefined): boolean {
  if (provider.isPublic) return false
  return mode !== 'trusted_only' || !provider.trainsOnData
}

export function assemblePrompt(input: PromptInput): ChatMessage[] {
  const blocks: string[] = [PERSONA]
  if (input.knowledge.length) blocks.push(['Твои знания:', ...input.knowledge.map((k) => `- ${k.text}`)].join('\n'))
  const personal = input.includePersonal ? personalBlock(input) : null
  if (personal) blocks.push(personal)
  blocks.push(REMEMBER_RULES)
  const addition = blocks.join('\n\n')

  const [first, ...rest] = input.messages
  if (first?.role === 'system') {
    return [{ role: 'system', content: `${first.content}\n\n${addition}` }, ...rest]
  }
  return [{ role: 'system', content: addition }, ...input.messages]
}
