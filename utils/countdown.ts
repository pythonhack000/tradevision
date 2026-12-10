import { tr } from './i18n'
/**
 * The candle countdown as it sits under the price on the axis, TradingView style: "13:16:05",
 * "04:09" under an hour, "2д 03:16" past a day. Input is the header's "13h 16m 05s" text.
 */
export function axisCountdown(timeLeft: string): string {
  const part = (unit: string) => Number(new RegExp(`(\\d+)${unit}`).exec(timeLeft)?.[1] ?? 0)
  const [d, h, m, s] = [part('d'), part('h'), part('m'), part('s')]
  const pad = (n: number) => String(n).padStart(2, '0')
  if (d > 0) return tr('{0}д {1}:{2}', d, pad(h), pad(m))
  if (h > 0) return `${pad(h)}:${pad(m)}:${pad(s)}`
  if (/\d/.test(timeLeft) && !/[dhms]/.test(timeLeft)) return timeLeft
  return `${pad(m)}:${pad(s)}`
}
