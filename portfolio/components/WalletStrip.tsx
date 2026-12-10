import { LOCALE, tr } from '../../utils/i18n'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { motion } from 'motion/react'
import type { CryptoAsset } from '../data/types'
import { CHAIN_INFO } from '../data/walletService'
import { usePortfolio } from '../store'
import { useNetWorth } from '../useNetWorth'
import { convert, formatMoney } from '../domain/money'
import { valueAsset } from '../domain/valuation'
import { EASE, ENTER } from '../motion'

const CARD_STAGGER = 0.06
const FLASH_MS = 2200
const NETWORK_TAG: Record<string, string> = { tron: 'TRC-20', eth: 'ERC-20', btc: 'BTC', sol: 'SOL', ton: 'TON' }

type Props = { onOpen: (id: string) => void; onAdd: () => void }

/** Big faint coin mark in the corner of each card. */
const COIN_MARK: Record<string, string> = { USDT: '₮', BTC: '₿', ETH: 'Ξ', SOL: '◎', TON: '◆' }
/** Degrees a card leans toward the pointer at its edge. */
const MAX_TILT_DEG = 9

type TileProps = {
  wallet: CryptoAsset
  usd: number
  primary: 'USD' | 'TJS'
  rates: Parameters<typeof convert>[3]
  /** Changes when money just moved on this wallet; replays the flash. */
  flashKey?: number
  onOpen: () => void
}

/** A wallet card that tilts toward the pointer with a moving glare, like plastic under a lamp. */
function WalletTile({ wallet: w, usd, primary, rates, flashKey, onOpen }: TileProps) {
  const ref = useRef<HTMLButtonElement>(null)
  const [isFlashing, setIsFlashing] = useState(false)

  useEffect(() => {
    if (!flashKey) return
    setIsFlashing(true)
    const t = setTimeout(() => setIsFlashing(false), FLASH_MS)
    return () => clearTimeout(t)
  }, [flashKey])

  const tilt = (e: PointerEvent<HTMLButtonElement>) => {
    const el = ref.current
    if (!el || e.pointerType !== 'mouse' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const r = el.getBoundingClientRect()
    const px = (e.clientX - r.left) / r.width
    const py = (e.clientY - r.top) / r.height
    el.style.setProperty('--ry', `${(px - 0.5) * 2 * MAX_TILT_DEG}deg`)
    el.style.setProperty('--rx', `${(0.5 - py) * 2 * MAX_TILT_DEG}deg`)
    el.style.setProperty('--gx', `${px * 100}%`)
    el.style.setProperty('--gy', `${py * 100}%`)
  }
  const reset = () => {
    ref.current?.style.setProperty('--rx', '0deg')
    ref.current?.style.setProperty('--ry', '0deg')
  }

  return (
    <button ref={ref} type="button" onClick={onOpen} onPointerMove={tilt} onPointerLeave={reset} data-sfx="open"
      className={`tb-wallet-tile tb-keep-border group relative flex h-[168px] w-[272px] flex-col justify-between overflow-hidden rounded-2xl border border-white/[0.09] bg-[#141414] p-4 text-left hover:border-white/25 ${isFlashing ? 'tb-wallet-flash' : ''}`}>
      <span className="pointer-events-none absolute -bottom-6 -right-2 select-none text-[120px] font-bold leading-none text-white/[0.04]" aria-hidden="true">
        {COIN_MARK[w.symbol] ?? '◆'}
      </span>
      <span className="tb-wallet-glare pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" aria-hidden="true" />
      {/* One accent mark per card: the network stripe. */}
      <span className="absolute inset-y-0 left-0 w-[3px] bg-[var(--tb-accent)]" aria-hidden="true" />
      <span className="relative flex items-center justify-between gap-3">
        <span className="truncate text-[13px] text-white/80">{w.name}</span>
        <span className="shrink-0 rounded-md bg-white/[0.08] px-1.5 py-0.5 text-[11px] text-white/70">{NETWORK_TAG[w.chain!]}</span>
      </span>
      <span data-money className="relative block">
        <span className="block text-[26px] font-semibold leading-none text-white tabular-nums">
          {w.qty.toLocaleString(LOCALE, { maximumFractionDigits: w.qty >= 100 ? 2 : 6 })} <span className="text-[14px] text-white/50">{w.symbol}</span>
        </span>
        <span className="mt-1 block text-[13px] text-white/50 tabular-nums">{usd > 0 ? formatMoney(convert(usd, 'USD', primary, rates), primary) : tr('нет цены')}</span>
      </span>
      <span className="relative flex items-center justify-between text-[12px] text-white/45">
        <span className="font-mono">{w.address!.slice(0, 5)}…{w.address!.slice(-5)}</span>
        <span>{CHAIN_INFO[w.chain!].label.replace(tr('USDT в сети '), '')}</span>
      </span>
    </button>
  )
}

/** Wallets as cards in a wallet: swipe through, tap one to receive or see its transfers. */
export function WalletStrip({ onOpen, onAdd }: Props) {
  const assets = usePortfolio((s) => s.assets)
  const primary = usePortfolio((s) => s.primaryCcy)
  const { prices, rates } = useNetWorth()
  const wallets = assets.filter((a): a is CryptoAsset => a.kind === 'crypto' && !!a.address && !!a.chain)
  const moves = usePortfolio((s) => s.walletMoves)

  return (
    <section className="mt-10" aria-label={tr('Кошельки')}>
      <h2 className="mb-3 text-sm text-[var(--text-secondary)]">{tr('Кошельки')}</h2>
      <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 py-3 sm:mx-0 sm:px-1">
        {wallets.map((w, i) => (
          <motion.div key={w.id} className="shrink-0 snap-start"
            initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: ENTER, ease: EASE, delay: i * CARD_STAGGER }}>
            <WalletTile wallet={w} usd={valueAsset(w, prices, rates)} primary={primary} rates={rates}
              flashKey={moves.find((m) => m.id === w.id)?.at} onOpen={() => onOpen(w.id)} />
          </motion.div>
        ))}
        <button type="button" onClick={onAdd} data-sfx="open"
          className="tb-keep-border flex h-[168px] w-[200px] shrink-0 snap-start flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-white/20 text-white/60 hover:border-[var(--tb-accent)] hover:text-[var(--tb-accent)]">
          <span className="text-[28px] leading-none">+</span>
          <span className="text-[13px]">{tr('Кошелёк по адресу')}</span>
        </button>
      </div>
    </section>
  )
}
