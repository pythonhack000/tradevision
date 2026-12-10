import { LOCALE, tr } from '../../utils/i18n'
import { useState, type ReactNode } from 'react'
import { motion } from 'motion/react'
import type { Asset, CryptoAsset } from '../data/types'
import { CHAIN_INFO } from '../data/walletService'
import { KIND_LABEL, timeAgo } from '../labels'
import { sfx } from '../sound/sfx'
import { QrCode } from './QrCode'

// The pocket, the stitching and the spring of the cards come from ncdai's Wallet
// (https://21st.dev/@ncdai/components/chanhdai-wallet, MIT), redrawn in chalk for this board.
const POCKET = 'M24 0H140C158 0 164 32 192 32C220 32 226 0 244 0H360A24 24 0 0 1 384 24V216A24 24 0 0 1 360 240H24A24 24 0 0 1 0 216V24A24 24 0 0 1 24 0Z'
const STITCH = 'M12 24V216A12 12 0 0 0 24 228H360A12 12 0 0 0 372 216V24'
const SPRING = { type: 'spring', visualDuration: 0.4, bounce: 0.25 } as const
const POCKET_H = 216
const CARD_H = 212
const STRIP = 48
const EMPTY_STRIP = 92
const MAX_STRIPS_H = 210
const PEEK = 10
const PULL_GAP = 14
const COPIED_MS = 1500
/** Bone, graphite, ash: neutral cards, told apart by their tone. */
const SKINS = ['bg-[#e9e5da] text-[#141414]', 'bg-[#2c2b29] text-white', 'bg-[#8f8b82] text-[#111]', 'bg-[#1d1c1b] text-white'] as const

export type Money = { asset: Asset; usd: number }
type Props = {
  cards: readonly Money[]
  totalText: string
  money: (usd: number) => string
  onOpen: (wallet: CryptoAsset) => void
  onFind: (asset: Asset) => void
  onAdd: () => void
}

const shorten = (a: string) => (a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-6)}` : a)

function Pocket({ children }: { children: ReactNode }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20" style={{ height: POCKET_H }}>
      <svg viewBox="0 0 384 240" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
        <defs>
          <linearGradient id="tb-leather" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#24221f" /><stop offset="1" stopColor="#151412" /></linearGradient>
          <filter id="tb-leather-grain" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="3" seed="8" />
            <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.35 -0.1" />
            <feComposite in2="SourceGraphic" operator="in" />
          </filter>
        </defs>
        <path d={POCKET} fill="url(#tb-leather)" style={{ filter: 'drop-shadow(0 -6px 10px rgb(0 0 0 / 0.55))' }} />
        <path d={POCKET} fill="#fff" filter="url(#tb-leather-grain)" opacity={0.4} />
        <path d={POCKET} fill="none" stroke="#fff" strokeOpacity={0.12} vectorEffect="non-scaling-stroke" />
        <path d={STITCH} fill="none" stroke="var(--chalk)" strokeOpacity={0.5} strokeWidth={1.6} strokeDasharray="7 6" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {children}
    </div>
  )
}

function CardFace({ card, isPulled, money, onOpen, onFind }: { card: Money; isPulled: boolean } & Pick<Props, 'money' | 'onOpen' | 'onFind'>) {
  const { asset, usd } = card
  const [isCopied, setIsCopied] = useState(false)
  const wallet = asset.kind === 'crypto' && asset.address && asset.chain ? { ...asset, address: asset.address, chain: asset.chain } : null
  const copy = async () => {
    if (!wallet) return
    try {
      await navigator.clipboard.writeText(wallet.address)
      setIsCopied(true)
      setTimeout(() => setIsCopied(false), COPIED_MS)
    } catch (error) {
      console.warn('Clipboard unavailable', error)
    }
  }
  return (
    <div inert={!isPulled} className="flex flex-1 flex-col justify-between px-5 pb-4">
      <p data-money className="tb-hand truncate pr-3 text-[40px] leading-none">
        {asset.kind === 'crypto' ? `${asset.qty.toLocaleString(LOCALE, { maximumFractionDigits: asset.qty >= 1 ? 2 : 6 })} ${asset.symbol}` : money(usd)}
      </p>
      <div className="flex items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="truncate text-[12px] opacity-70">
          {wallet ? `${CHAIN_INFO[wallet.chain].label}, ${shorten(wallet.address)}` : KIND_LABEL[asset.kind]}
        </p>
        <p className="truncate text-[12px] opacity-70">{timeAgo(wallet?.syncedAt ?? asset.updatedAt)}</p>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] font-medium">
          {wallet ? (
            <>
              <button type="button" onClick={() => void copy()} className="text-left underline-offset-4 hover:underline">{isCopied ? tr('Скопировано') : tr('Скопировать адрес')}</button>
              <button type="button" data-sfx="open" onClick={() => onOpen(asset as CryptoAsset)} className="text-left underline-offset-4 hover:underline">{tr('Переводы')}</button>
            </>
          ) : (
            <button type="button" onClick={() => onFind(asset)} className="text-left underline-offset-4 hover:underline">{tr('Изменить')}</button>
          )}
        </div>
      </div>
      {wallet && isPulled && <span className="shrink-0"><QrCode value={wallet.address} size={88} label={tr('QR-код адреса {0}', shorten(wallet.address))} /></span>}
      </div>
    </div>
  )
}

/** Money you can spend, as cards in a leather wallet: hover to peek, click to pull one out. */
export function LeatherWallet({ cards, totalText, money, onOpen, onFind, onAdd }: Props) {
  const [pulledId, setPulledId] = useState<string | null>(null)
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const pulled = cards.some((c) => c.asset.id === pulledId) ? pulledId : null
  const inPocket = cards.filter((c) => c.asset.id !== pulled)
  const strip = Math.min(STRIP, MAX_STRIPS_H / Math.max(1, inPocket.length))
  const strips = cards.length === 0 ? EMPTY_STRIP : strip * inPocket.length
  const lift = pulled ? CARD_H + PULL_GAP : 0
  const top = lift + strips

  return (
    <motion.section aria-label={tr('Кошелёк')} className="relative w-full" initial={false} animate={{ height: top + POCKET_H - 8 }} transition={SPRING}>
      <div className="absolute inset-x-0 bottom-0 rounded-[24px] bg-[#0f0e0d] ring-1 ring-white/[0.07]" style={{ height: POCKET_H + 18 }} />
      {cards.map((card, i) => {
        const isPulled = card.asset.id === pulled
        const y = isPulled ? 0 : lift + inPocket.indexOf(card) * strip - (hoveredId === card.asset.id ? PEEK : 0)
        return (
          <motion.div key={card.asset.id} initial={{ y: top + 40 }} animate={{ y }} transition={SPRING} style={{ height: CARD_H, zIndex: isPulled ? 0 : 1 + i }}
            onPointerEnter={() => { if (hoveredId !== card.asset.id) sfx.play('move'); setHoveredId(card.asset.id) }} onPointerLeave={() => setHoveredId(null)}
            className={`absolute inset-x-3 top-0 flex flex-col overflow-hidden rounded-2xl ring-1 ring-black/40 ${SKINS[i % SKINS.length]}`}>
            <button type="button" data-sfx="open" aria-expanded={isPulled} onClick={() => setPulledId(isPulled ? null : card.asset.id)}
              className="flex h-12 w-full shrink-0 items-center justify-between gap-4 px-5 text-left text-[14px] font-medium">
              <span className="truncate">{card.asset.name}</span>
              <span data-money className="shrink-0 tabular-nums">{card.usd === 0 && card.asset.kind === 'crypto' ? tr('нет цены') : money(card.usd)}</span>
            </button>
            <CardFace card={card} isPulled={isPulled} money={money} onOpen={onOpen} onFind={onFind} />
          </motion.div>
        )
      })}
      {cards.length === 0 && (
        <button type="button" data-sfx="open" onClick={onAdd} className="absolute inset-x-3 top-0 flex items-start rounded-2xl border-2 border-dashed border-white/20 px-5 pt-3 text-left text-[14px] text-mute transition-colors hover:border-white/50 hover:text-fg" style={{ height: CARD_H }}>
          {tr('Вставь адрес кошелька, карта появится тут')}
        </button>
      )}
      <Pocket>
        <div className="absolute inset-x-7 bottom-7">
          <p className="flex items-baseline justify-between gap-4 text-[13px] text-mute">
            {tr('В кошельке')}
            <button type="button" data-sfx="open" onClick={onAdd} className="pointer-events-auto shrink-0 hover:text-fg">{tr('Добавить кошелёк')}</button>
          </p>
          <p data-money className="tb-hand pointer-events-auto mt-1 w-fit pr-3 text-[48px] leading-none text-[var(--chalk)]">{totalText}</p>
        </div>
      </Pocket>
    </motion.section>
  )
}
