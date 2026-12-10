import { tr } from '../../utils/i18n'
import { useCallback, useState } from 'react'
import { motion } from 'motion/react'
import { KINDS, type Asset, type CryptoAsset, type Kind } from '../data/types'
import { KIND_LABEL } from '../labels'
import { usePortfolio } from '../store'
import { useNetWorth } from '../useNetWorth'
import { convert, formatMoney } from '../domain/money'
import { allocationShares, valueAsset } from '../domain/valuation'
import { MILESTONE_STEP_USD, milestoneFloor } from '../domain/milestones'
import { portfolioProfit } from '../domain/profit'
import { LIQUID } from '../domain/remark'
import { chalkLine } from '../board/doodles'
import { EASE } from '../motion'
import { LeatherWallet } from './LeatherWallet'
import { WalletCard } from './WalletCard'

const BAR_W = 360
const BAR = chalkLine([[2, 5], [BAR_W * 0.5, 4], [BAR_W - 2, 5]], 1.2)

/** One chalk stroke on a faint track. */
function ChalkBar({ share, isAccent = false }: { share: number; isAccent?: boolean }) {
  return (
    <svg viewBox={`0 0 ${BAR_W} 10`} preserveAspectRatio="none" className="mt-1.5 h-2.5 w-full" aria-hidden="true">
      <path d={BAR} fill="none" stroke="#fff" strokeOpacity={0.09} strokeWidth={4} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <motion.path d={BAR} fill="none" stroke={isAccent ? 'var(--tb-accent)' : 'var(--chalk)'} strokeWidth={4} strokeLinecap="round" vectorEffect="non-scaling-stroke"
        initial={{ clipPath: 'inset(-9px 100% -9px 0)' }} animate={{ clipPath: `inset(-9px ${100 - Math.max(1.5, Math.min(100, share * 100))}% -9px 0)` }} transition={{ duration: 0.9, ease: EASE }} />
    </svg>
  )
}

const pctText = (share: number) => `${share >= 0 ? '+' : '−'}${Math.abs(share * 100).toFixed(1)}%`

type Props = { onAddWallet: () => void; onFind: (kind: Kind) => void }

/** The side of the capital screen: the wallet to spend from, what the money is made of, the next round number. */
export function CapitalAside({ onAddWallet, onFind }: Props) {
  const assets = usePortfolio((s) => s.assets)
  const primary = usePortfolio((s) => s.primaryCcy)
  const { byKind, totalUsd, prices, rates, heat } = useNetWorth()
  const isReading = usePortfolio((s) => s.isReadingWallets)
  const refreshWallets = usePortfolio((s) => s.refreshWallets)
  const [openId, setOpenId] = useState<string | null>(null)
  const close = useCallback(() => setOpenId(null), [])
  const open = assets.find((a): a is CryptoAsset => a.id === openId && a.kind === 'crypto') ?? null
  const money = (usd: number) => formatMoney(convert(usd, 'USD', primary, rates), primary)

  const cards = assets.filter((a) => LIQUID.includes(a.kind)).map((asset) => ({ asset, usd: valueAsset(asset, prices, rates) })).sort((a, b) => b.usd - a.usd)
  const shares = allocationShares(byKind)
  const kinds = KINDS.filter((k) => shares[k] > 0).sort((a, b) => shares[b] - shares[a])
  const profit = portfolioProfit(assets, prices, rates)
  const floor = milestoneFloor(totalUsd)
  const next = floor + MILESTONE_STEP_USD

  return (
    <aside className="space-y-10">
      <LeatherWallet cards={cards} totalText={money(cards.reduce((sum, c) => sum + c.usd, 0))} money={money}
        onOpen={(w) => setOpenId(w.id)} onFind={(a: Asset) => onFind(a.kind)} onAdd={onAddWallet}
        isReading={isReading} onRefresh={() => void refreshWallets()} />

      {kinds.length > 0 && (
        <section aria-label={tr('Из чего собрано')}>
          <h3 className="tb-hand text-[28px] leading-none text-white">{tr('Из чего собрано')}</h3>
          <ul className="mt-3 space-y-2.5">
            {kinds.map((k, i) => (
              <li key={k}>
                <button type="button" data-sfx="move" onClick={() => onFind(k)} className="block w-full text-left text-[14px] text-fg/90 hover:text-white">
                  <span className="flex justify-between gap-4"><span>{KIND_LABEL[k]}</span><span className="tabular-nums text-mute">{Math.round(shares[k] * 100)}%</span></span>
                  <ChalkBar share={shares[k]} isAccent={i === 0} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {totalUsd > 0 && (
        <section aria-label={tr('Следующая цифра')} className="text-[14px] leading-relaxed text-mute">
          <h3 className="tb-hand text-[28px] leading-none text-white">{tr('Следующая цифра')} <span data-money>{formatMoney(next, 'USD')}</span></h3>
          <ChalkBar share={(totalUsd - floor) / MILESTONE_STEP_USD} isAccent />
          <p data-money className="mt-2 tabular-nums">{tr('Осталось {0}', formatMoney(next - totalUsd, 'USD'))}</p>
          <p>{heat === 0 ? tr('Риск спокойный') : tr('Риск портфеля {0} из 5', heat)}</p>
        </section>
      )}

      {assets.length > 0 && (
        <section aria-label={tr('Прибыль')} className="text-[14px] leading-relaxed text-mute">
          <h3 className="tb-hand text-[28px] leading-none text-white">{tr('Прибыль')}</h3>
          {profit.tracked > 0 ? (
            <p data-money className="mt-2 tabular-nums">
              <span className={`block text-[20px] ${profit.gainUsd < 0 ? 'text-down' : 'text-white'}`}>{profit.gainUsd >= 0 ? '+' : '−'}{money(Math.abs(profit.gainUsd))}, {pctText(profit.pct)}</span>
              {tr('Вложил ')}{money(profit.investedUsd)}{tr(', сейчас это ')}{money(profit.worthUsd)}
              {profit.tracked < profit.total && tr('. Учтено {0} из {1} активов: у остальных не указано «Вложил»', profit.tracked, profit.total)}
            </p>
          ) : (
            <p className="mt-2">{tr('Чтобы видеть, сколько ты поднял, укажи у активов, сколько в них вложил: кнопка «Изменить» у каждого актива ниже.')}</p>
          )}
        </section>
      )}
      <WalletCard wallet={open} onClose={close} />
    </aside>
  )
}
