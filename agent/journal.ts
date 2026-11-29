import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'

export type JournalNote = {
  id: string
  text: string
  symbol: string
  timeframe: string
  price: number
  createdAt: number
  source: 'ai' | 'user'
}

const MAX_NOTES = 500

type JournalState = {
  notes: JournalNote[]
  add: (input: Omit<JournalNote, 'id' | 'createdAt'>) => JournalNote
  remove: (id: string) => void
}

export const useJournal = create<JournalState>()(
  persist(
    (set) => ({
      notes: [],
      add: (input) => {
        const note: JournalNote = { ...input, id: crypto.randomUUID(), createdAt: Date.now() }
        set((s) => ({ notes: [note, ...s.notes].slice(0, MAX_NOTES) }))
        return note
      },
      remove: (id) => set((s) => ({ notes: s.notes.filter((n) => n.id !== id) })),
    }),
    { name: 'tb.agent.journal', storage: createJSONStorage(() => localStorage) },
  ),
)
