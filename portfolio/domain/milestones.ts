export const MILESTONE_STEP_USD = 10_000
const KEY = 'tb.portfolio.milestone'

export function milestoneFloor(totalUsd: number): number {
  return Math.floor(Math.max(0, totalUsd) / MILESTONE_STEP_USD) * MILESTONE_STEP_USD
}

/** Returns the milestone just crossed (once per milestone), or null. */
export function takeNewMilestone(totalUsd: number, storage: Storage = localStorage): number | null {
  const floor = milestoneFloor(totalUsd)
  const seen = Number(storage.getItem(KEY) ?? 0)
  if (floor <= seen || floor === 0) return null
  storage.setItem(KEY, String(floor))
  return floor
}
