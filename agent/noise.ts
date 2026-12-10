// How far a target is in average true ranges. The backtest (backtest/results/report.md) found that the
// analyzer's calls hit 48.8% of the time, a coin flip, and most of them aim closer than one ATR: inside the
// range a single candle usually covers. The chart says so under such a target instead of hiding it.
import { tr } from '../utils/i18n'
import type { CandleData } from '../types'

/** ATR period, the usual 14 bars. */
export const ATR_BARS = 14
/** A target closer than this many ATRs sits inside one candle's ordinary noise. */
export const NOISE_ATR = 1
/** Shown under such a target; the number comes from `npm run backtest`. */
export const NOISE_NOTE = tr('в шуме одной свечи · бэктест: 49%, монетка')

/** Shown under every other forecast; the number comes from `npm run backtest:rules`. */
export const COIN_NOTE = tr('бэктест: 52 из 100, почти монетка')

/** Average true range of the last ATR_BARS bars, using only the candles given. */
export function atr(candles: readonly CandleData[]): number {
  const bars = candles.slice(-(ATR_BARS + 1))
  let sum = 0
  for (let i = 1; i < bars.length; i += 1) {
    const c = bars[i]
    const prev = bars[i - 1].close
    sum += Math.max(c.high - c.low, Math.abs(c.high - prev), Math.abs(c.low - prev))
  }
  return bars.length > 1 ? sum / (bars.length - 1) : 0
}

/** Distance from `from` to `target` in ATRs, or null when the candles give no range to measure with. */
export function atrMultiple(candles: readonly CandleData[], from: number, target: number): number | null {
  const range = atr(candles)
  return range > 0 ? Math.abs(target - from) / range : null
}

/** True when the target is closer than NOISE_ATR: the move could happen inside one ordinary candle. */
export function isWithinNoise(candles: readonly CandleData[], from: number, target: number): boolean {
  const m = atrMultiple(candles, from, target)
  return m !== null && m < NOISE_ATR
}
