/** What the page remembers about the previous session, to tell the user what changed since. */
export type Visit = {
  at: number
  /** Last seen price per symbol. */
  prices: Record<string, number>
  totalUsd: number | null
}

const KEY = 'tb.agent.lastVisit'

export function readVisit(): Visit | null {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (!raw || typeof raw !== 'object') return null
    const v = raw as Partial<Visit>
    if (typeof v.at !== 'number' || typeof v.prices !== 'object' || v.prices === null) return null
    return { at: v.at, prices: v.prices, totalUsd: typeof v.totalUsd === 'number' ? v.totalUsd : null }
  } catch {
    return null
  }
}

export function writeVisit(visit: Visit) {
  try {
    localStorage.setItem(KEY, JSON.stringify(visit))
  } catch (error) {
    console.warn('Visit not saved', error)
  }
}
