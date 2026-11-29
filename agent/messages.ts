import { useAIStore, type AIChatMessage } from '../store/aiStore'
import type { Receipt } from './executor'

/** Applies `update` to one message wherever it lives in the saved chats. */
export function updateMessage(id: string, update: (m: AIChatMessage) => AIChatMessage) {
  useAIStore.setState((s) => ({
    chatHistory: s.chatHistory.map((c) =>
      c.messages.some((m) => m.id === id) ? { ...c, messages: c.messages.map((m) => (m.id === id ? update(m) : m)) } : c,
    ),
  }))
}

/** Adds (or replaces, by key) a receipt under a reply. */
export function appendReceipt(messageId: string, receipt: Receipt) {
  updateMessage(messageId, (m) => ({ ...m, receipts: [...(m.receipts ?? []).filter((r) => r.key !== receipt.key), receipt] }))
}
