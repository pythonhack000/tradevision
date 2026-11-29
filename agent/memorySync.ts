// Keeps the AI's server memory in step with the journal, and lets the person see and erase it.
import { postCloud } from '../services/cloudAI'
import { useJournal, type JournalNote } from './journal'

const SYNC_DEBOUNCE_MS = 2_000
/** The server embeds 5 new notes per call, so a full 500-note journal needs up to 100 rounds. */
const MAX_CATCH_UP_ROUNDS = 100

export type MemoryKind = 'note' | 'fact' | 'conclusion' | 'lesson' | 'style' | 'knowledge'
export type MemoryItem = { id: string; kind: MemoryKind; text: string; symbol: string | null; created_at: string }

type SyncResult = { added: number; removed: number; pending: number }

function toWire(notes: readonly JournalNote[]) {
  return notes.map((n) => ({ id: n.id, text: n.text, symbol: n.symbol }))
}

async function syncNow(notes: readonly JournalNote[]): Promise<void> {
  // The server embeds new notes in batches; a big first sync takes a few rounds.
  for (let round = 0; round < MAX_CATCH_UP_ROUNDS; round++) {
    const result = await postCloud<SyncResult>('journal.sync', { notes: toWire(notes) })
    if (!result.pending) return
  }
}

export function startJournalSync(): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null
  const schedule = () => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      syncNow(useJournal.getState().notes).catch((error) => console.warn('Journal sync to AI memory failed, will retry on next change', error))
    }, SYNC_DEBOUNCE_MS)
  }
  if (useJournal.getState().notes.length) schedule()
  const unsubscribe = useJournal.subscribe((state, prev) => {
    if (state.notes !== prev.notes) schedule()
  })
  return () => {
    unsubscribe()
    if (timer) clearTimeout(timer)
  }
}

export async function listMemory(): Promise<MemoryItem[]> {
  const { items } = await postCloud<{ items: MemoryItem[] }>('memory.list')
  return items
}

export async function deleteMemory(id: string): Promise<void> {
  await postCloud('memory.delete', { id })
}
