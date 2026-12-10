// One way to book a closed position, whether the browser saw the stop/take or the server did.
import { tr } from '../../utils/i18n'
import { useJournal } from '../../agent/journal'
import { sfx } from '../sound/sfx'
import { pnlAt, type ExitReason, type Position } from './positions'
import { useTrading } from './tradingStore'

export function bookClose(p: Position, exitPrice: number, reason: Exclude<ExitReason, 'manual'>, at: number): void {
  if (!useTrading.getState().positions.some((x) => x.id === p.id)) return
  useTrading.getState().closePosition(p.id, exitPrice, reason, at)
  const pnl = pnlAt(p, exitPrice)
  const how = reason === 'take' ? tr('тейку') : tr('стопу')
  const against = p.gate === 'no_go' ? tr(' Вход был против вердикта Лилит.') : ''
  useJournal.getState().add({
    symbol: p.symbol, timeframe: '1m', price: exitPrice, source: 'user',
    text: tr('Сделка {0} закрыта по {1} {2}: {3}{4}$.{5}', p.side === 'long' ? tr('лонг') : tr('шорт'), how, exitPrice, pnl >= 0 ? '+' : '', pnl.toFixed(2), against),
  })
  sfx.play(pnl >= 0 ? 'income' : 'loss')
}
