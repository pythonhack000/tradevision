import { LOCALE, tr } from '../../utils/i18n'
import { useCallback, useState } from 'react'
import { KINDS, type Asset, type Kind } from '../data/types'
import { KIND_LABEL, timeAgo } from '../labels'
import { usePortfolio } from '../store'
import { useNetWorth } from '../useNetWorth'
import { convert, formatMoney } from '../domain/money'
import { allocationShares, gainSincePurchase, valueAsset } from '../domain/valuation'
import { fineGrams, METAL_LABEL, purityLabel } from '../domain/gold'
import { CHAIN_INFO, explorerUrl } from '../data/walletService'
import { sfx } from '../sound/sfx'
import { AssetForm } from './AssetForm'
import { assetDayChange } from '../domain/dayChange'
import { WalletCard } from './WalletCard'
import type { CryptoAsset } from '../data/types'

const COPIED_MS = 1500

function describe(asset: Asset): string {
  switch (asset.kind) {
    case 'metals':
      return tr('{0} {1}, {2} г, чистого {3} г', METAL_LABEL[asset.metal], purityLabel(asset.purity), asset.grams, fineGrams(asset.grams, asset.purity).toFixed(2))
    case 'realEstate':
      return [asset.mortgage ? tr('ипотека {0}', formatMoney(asset.mortgage, asset.ccy)) : null, asset.address].filter(Boolean).join(', ') || tr('оценка вручную')
    case 'crypto':
      if (asset.address && asset.chain) {
        const synced = asset.syncedAt ? tr('обновлён {0}', timeAgo(asset.syncedAt)) : tr('ещё не читался')
        return `${asset.qty.toLocaleString(LOCALE, { maximumFractionDigits: 6 })} ${asset.symbol}, ${CHAIN_INFO[asset.chain].label}, ${synced}`
      }
      return `${asset.qty.toLocaleString(LOCALE, { maximumFractionDigits: 8 })} ${asset.symbol}`
    case 'debt':
      return tr('должен {0}', formatMoney(asset.value, asset.ccy))
    default:
      return formatMoney(asset.value, asset.ccy)
  }
}

type RowProps = { asset: Asset; valueUsd: number; primary: 'USD' | 'TJS'; rates: Parameters<typeof convert>[3]; onOpenWallet: () => void }

function Row({ asset, valueUsd, primary, rates, onOpenWallet }: RowProps) {
  const save = usePortfolio((s) => s.saveAsset)
  const remove = usePortfolio((s) => s.removeAsset)
  const [mode, setMode] = useState<'view' | 'edit' | 'confirm'>('view')
  const [isOpen, setIsOpen] = useState(false)
  const [isCopied, setIsCopied] = useState(false)
  const move = usePortfolio((s) => s.walletMoves.find((m) => m.id === asset.id))
  const wallet = asset.kind === 'crypto' && asset.address && asset.chain ? { address: asset.address, chain: asset.chain } : null
  const copyAddress = async () => {
    if (!wallet) return
    try {
      await navigator.clipboard.writeText(wallet.address)
      setIsCopied(true)
      setTimeout(() => setIsCopied(false), COPIED_MS)
    } catch (error) {
      console.warn('Clipboard unavailable', error)
    }
  }
  const gain = gainSincePurchase(asset, valueUsd, rates)
  const day = assetDayChange(asset, usePortfolio((s) => s.crypto))
  const money = (usd: number) => formatMoney(convert(usd, 'USD', primary, rates), primary)

  if (mode === 'edit') {
    return (
      <li className="py-5">
        <AssetForm kind={asset.kind} initial={asset} onCancel={() => setMode('view')}
          onSubmit={(a) => void save(a).then(() => { sfx.play('saved'); setMode('view') })} />
      </li>
    )
  }
  return (
    <li className="border-b border-line">
      <button type="button" data-sfx="move" aria-expanded={isOpen} onClick={() => { setIsOpen(!isOpen); setMode('view') }}
        className="grid w-full grid-cols-[1fr_auto] gap-x-6 py-4 text-left transition-colors hover:bg-white/[0.025]">
        <span className="min-w-0">
          <span className="block truncate text-[16px] text-white">
            {asset.name}
            {move && <span data-money className="ml-3 text-[13px] text-[var(--tb-accent)]">{move.delta > 0 ? '+' : '−'}{Math.abs(move.delta).toLocaleString(LOCALE, { maximumFractionDigits: 6 })} {move.symbol}</span>}
          </span>
          <span data-money className="mt-0.5 block truncate text-[12px] text-mute tabular-nums">{describe(asset)}</span>
        </span>
        <span className="text-right">
          <span data-money className={`block text-[16px] tabular-nums ${valueUsd < 0 ? 'text-down' : 'text-white'}`}>{valueUsd === 0 && asset.kind === 'crypto' ? tr('нет цены') : money(valueUsd)}</span>
          {gain ? (
            <span data-money className={`mt-0.5 block text-[12px] tabular-nums ${gain.usd >= 0 ? 'text-mute' : 'text-down'}`}>
              {gain.usd >= 0 ? '+' : '−'}{money(Math.abs(gain.usd))}, {gain.pct >= 0 ? '+' : '−'}{Math.abs(gain.pct * 100).toFixed(1)}%
            </span>
          ) : day && Math.abs(day.pct) >= 0.0005 ? (
            <span className={`mt-0.5 block text-[12px] tabular-nums ${day.usd >= 0 ? 'text-mute' : 'text-down'}`}>
              {day.pct >= 0 ? '+' : '−'}{Math.abs(day.pct * 100).toFixed(1)}{tr('% за сутки')}
            </span>
          ) : null}
        </span>
      </button>
      {isOpen && (
      <div className="animate-fade-in flex flex-wrap gap-x-5 gap-y-2 pb-4 text-[13px]">
        {mode === 'confirm' ? (
          <>
            <span className="text-mute">{tr('Убрать «')}{asset.name}»?</span>
            <button type="button" onClick={() => void remove(asset.id)} className="text-down">{tr('Да, убрать')}</button>
            <button type="button" onClick={() => setMode('view')} className="text-mute hover:text-fg">{tr('Нет')}</button>
          </>
        ) : (
          <>
            {wallet && <button type="button" data-sfx="open" onClick={onOpenWallet} className="text-white hover:text-[var(--tb-accent)]">{tr('Открыть кошелёк')}</button>}
            <button type="button" onClick={() => setMode('edit')} className="text-mute hover:text-fg">{gain ? tr('Изменить') : tr('Изменить, указать «Вложил»')}</button>
            {wallet && (
              <>
                <button type="button" onClick={() => void copyAddress()} className="text-mute hover:text-fg">{isCopied ? tr('Скопировано') : tr('Скопировать адрес')}</button>
                <a href={explorerUrl(wallet.chain, wallet.address)} target="_blank" rel="noopener noreferrer" className="text-mute hover:text-fg">{tr('Открыть в обозревателе')}</a>
              </>
            )}
            <button type="button" onClick={() => setMode('confirm')} className="text-mute hover:text-down">{tr('Убрать')}</button>
          </>
        )}
      </div>
      )}
    </li>
  )
}

/** Every holding in one list, grouped by kind. Tap a row for what can be done with it. */
export function HoldingsList({ onAddWallet }: { onAddWallet: () => void }) {
  const assets = usePortfolio((s) => s.assets)
  const primary = usePortfolio((s) => s.primaryCcy)
  const refreshWallets = usePortfolio((s) => s.refreshWallets)
  const { byKind, prices, rates } = useNetWorth()
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [openWalletId, setOpenWalletId] = useState<string | null>(null)
  const closeWallet = useCallback(() => setOpenWalletId(null), [])
  const openWallet = assets.find((a): a is CryptoAsset => a.id === openWalletId && a.kind === 'crypto') ?? null
  const shares = allocationShares(byKind)
  const groups = KINDS.filter((k) => assets.some((a) => a.kind === k)).sort((a, b) => byKind[b] - byKind[a])
  const hasWallets = assets.some((a) => a.kind === 'crypto' && a.address)

  const refresh = async () => {
    setIsRefreshing(true)
    await refreshWallets()
    setIsRefreshing(false)
  }

  return (
    <section aria-label={tr('Активы')}>
      {groups.map((kind: Kind) => (
        <div key={kind} id={`group-${kind}`} className="mt-10 scroll-mt-6">
          <div className="flex items-baseline justify-between gap-4 border-b border-line pb-1">
            <h3 className="flex items-baseline gap-4">
              <span className="tb-hand text-[28px] leading-none text-white">{KIND_LABEL[kind]}</span>
              {kind === 'crypto' && hasWallets && (
                <button type="button" onClick={() => void refresh()} disabled={isRefreshing} className="text-[12px] text-mute hover:text-fg disabled:opacity-40">
                  {isRefreshing ? tr('обновляю…') : tr('обновить кошельки')}
                </button>
              )}
              {kind === 'crypto' && (
                <button type="button" data-sfx="open" onClick={onAddWallet} className="text-[12px] text-mute hover:text-fg">{tr('Кошелёк по адресу')}</button>
              )}
            </h3>
            <span data-money className="text-[13px] tabular-nums text-mute">
              {formatMoney(convert(byKind[kind], 'USD', primary, rates), primary)}{shares[kind] > 0 ? `, ${Math.round(shares[kind] * 100)}%` : ''}
            </span>
          </div>
          <ul>
            {assets.filter((a) => a.kind === kind).map((a) => (
              <Row key={a.id} asset={a} valueUsd={valueAsset(a, prices, rates)} primary={primary} rates={rates} onOpenWallet={() => setOpenWalletId(a.id)} />
            ))}
          </ul>
        </div>
      ))}
      <WalletCard wallet={openWallet} onClose={closeWallet} />
    </section>
  )
}
