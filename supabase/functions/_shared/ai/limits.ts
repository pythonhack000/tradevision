// Keeps one visitor (or everyone together) from burning the free provider quotas.

export const LIMITS = { perMinute: 10, perDay: 200, globalPerDay: 3000 } as const

export type UsageRow = { day_count: number; minute_count: number }
export type LimitVerdict = 'ok' | 'device_minute' | 'device_day' | 'global_day'

/** Counts already include the current request. */
export function limitVerdict(device: UsageRow, global: UsageRow): LimitVerdict {
  if (global.day_count > LIMITS.globalPerDay) return 'global_day'
  if (device.day_count > LIMITS.perDay) return 'device_day'
  if (device.minute_count > LIMITS.perMinute) return 'device_minute'
  return 'ok'
}
