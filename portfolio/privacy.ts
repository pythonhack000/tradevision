import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'

/** Hides every amount on the capital screen, for checking it in public. */
export const usePrivacy = create<{ isHidden: boolean; toggle: () => void }>()(
  persist((set) => ({ isHidden: false, toggle: () => set((s) => ({ isHidden: !s.isHidden })) }), {
    name: 'tb.portfolio.private',
    storage: createJSONStorage(() => localStorage),
  }),
)
