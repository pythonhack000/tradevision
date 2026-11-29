// Validates the browser's chat request before anything touches the database or a provider.
import type { ChatMessage } from './chain.ts'

const MAX_MESSAGES = 40
const MAX_MESSAGE_CHARS = 20_000
const MAX_TOTAL_CHARS = 60_000
const MAX_PERSONAL_CHARS = 8_000
const MAX_QUERY_CHARS = 2_000
const SYMBOL = /^[A-Z0-9]{3,15}$/
const ROLES: readonly ChatMessage['role'][] = ['system', 'user', 'assistant']

export type ChatRequest = { messages: ChatMessage[]; personalContext: string; query: string; symbol: string | null }

function parseMessage(raw: unknown): ChatMessage | null {
  if (!raw || typeof raw !== 'object') return null
  const { role, content } = raw as Record<string, unknown>
  if (typeof content !== 'string' || content.length > MAX_MESSAGE_CHARS) return null
  if (!ROLES.includes(role as ChatMessage['role'])) return null
  return { role: role as ChatMessage['role'], content }
}

export function parseChatRequest(body: unknown): ChatRequest | null {
  if (!body || typeof body !== 'object') return null
  const { messages: rawMessages, personalContext: rawPersonal, symbol } = body as Record<string, unknown>
  if (!Array.isArray(rawMessages) || rawMessages.length === 0 || rawMessages.length > MAX_MESSAGES) return null

  const messages: ChatMessage[] = []
  for (const raw of rawMessages) {
    const message = parseMessage(raw)
    if (!message) return null
    messages.push(message)
  }
  const total = messages.reduce((sum, m) => sum + m.content.length, 0)
  const last = messages[messages.length - 1]
  if (total > MAX_TOTAL_CHARS || last.role !== 'user' || !last.content.trim()) return null

  if (rawPersonal != null && (typeof rawPersonal !== 'string' || rawPersonal.length > MAX_PERSONAL_CHARS)) return null

  return {
    messages,
    personalContext: typeof rawPersonal === 'string' ? rawPersonal : '',
    query: last.content.slice(0, MAX_QUERY_CHARS),
    symbol: typeof symbol === 'string' && SYMBOL.test(symbol) ? symbol : null,
  }
}

const MAX_JOURNAL_NOTES = 500
const NOTE_TEXT_MAX = 1000
const NOTE_ID = /^[A-Za-z0-9_-]{1,100}$/

export type JournalNoteIn = { id: string; text: string; symbol: string | null }

/** Journal notes from the browser; empty ones are skipped, duplicates keep the first. */
export function parseJournalNotes(raw: unknown): JournalNoteIn[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_JOURNAL_NOTES) return null
  const seen = new Set<string>()
  const notes: JournalNoteIn[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') return null
    const { id, text, symbol } = item as Record<string, unknown>
    if (typeof id !== 'string' || !NOTE_ID.test(id) || typeof text !== 'string') return null
    const trimmed = text.trim()
    if (!trimmed || seen.has(id)) continue
    seen.add(id)
    notes.push({ id, text: trimmed.slice(0, NOTE_TEXT_MAX), symbol: typeof symbol === 'string' && SYMBOL.test(symbol) ? symbol : null })
  }
  return notes
}
