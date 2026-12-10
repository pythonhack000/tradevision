import type { CandleData } from '../types'
import { tr } from '../utils/i18n'
import { boardScenario, type TrendDirection } from './board'
import { formatPrice } from './format'

/**
 * The site's own breakdown, for when the model cannot tell its forecast straight. The words and the
 * arrow come from the same numbers, so they cannot disagree.
 */
export function boardReply(candles: readonly CandleData[], trend: TrendDirection): string | null {
  const s = boardScenario(candles, trend)
  if (!s) return null
  const price = s.path[0]
  const target = s.path[s.path.length - 1]
  const stop = s.path.length > 2 ? s.path[1] : null
  const isUp = target > price
  return [
    tr('Цена {0}, и вот что я вижу.', formatPrice(price)),
    stop === null
      ? (isUp ? tr('Скорее всего пойдёт вверх, к {0}.', formatPrice(target)) : tr('Скорее всего пойдёт вниз, к {0}.', formatPrice(target)))
      : isUp
        ? tr('Сначала откатит вниз, к {0}, а потом пойдёт вверх, к {1}.', formatPrice(stop), formatPrice(target))
        : tr('Сначала отскочит вверх, к {0}, а потом пойдёт вниз, к {1}.', formatPrice(stop), formatPrice(target)),
    s.breaksAbove ? tr('Закроется выше {0}, значит я ошиблась.', formatPrice(s.breaksAt)) : tr('Закроется ниже {0}, значит я ошиблась.', formatPrice(s.breaksAt)),
    tr('И не забывай: такие прогнозы сбываются 52 раза из 100. Без стопа не лезь.'),
    `[DRAW:PATH:${s.path.join(':')}:x]`,
  ].join(' ')
}
