import { tr } from '../../utils/i18n'
import type { ChartAnalysisResult } from '../../services/chartAnalysis'
import { formatPrice } from '../format'

const TREND = { bullish: tr('растёт'), bearish: tr('падает'), ranging: tr('во флэте') } as const
const VOLATILITY = { low: tr('тихо'), normal: tr('обычная'), high: tr('высокая'), extreme: tr('дикая') } as const

type Props = { symbol: string; timeframe: string; price: number; analysis: ChartAnalysisResult | null }

/** What the AI sees right now, in one line: the same numbers it reasons from. */
export function MarketStrip({ symbol, timeframe, price, analysis }: Props) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-4 py-2.5 border-b border-white/[0.06] text-[12px]">
      <span className="text-white/90 font-medium tabular-nums">
        {symbol} <span className="text-white/40 font-normal">{timeframe}</span> {price > 0 ? formatPrice(price) : '—'}
      </span>
      {analysis && (
        <span className="text-white/50 text-right">
          {TREND[analysis.trend.direction]}
          <span className="text-white/25"> {analysis.trend.strength}%</span>
          {tr(', волатильность ')}
          {analysis.volatility.isSqueezing ? tr('сжата') : VOLATILITY[analysis.volatility.regime]}
        </span>
      )}
    </div>
  )
}
