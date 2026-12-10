import { LOCALE, tr } from '../../utils/i18n'
import { createPortal } from 'react-dom'
import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import type { CryptoAsset } from '../data/types'
import { CHAIN_INFO, explorerUrl, fetchTransfers, hasTransferHistory, txUrl, type Transfer } from '../data/walletService'
import { usePortfolio } from '../store'
import { useNetWorth } from '../useNetWorth'
import { convert, formatMoney } from '../domain/money'
import { valueAsset } from '../domain/valuation'
import { timeAgo } from '../labels'
import { EASE, ENTER } from '../motion'
import { QrCode } from './QrCode'

const COPIED_MS = 1500

function short(a: string): string {
  return a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-6)}` : a
}

type Props = { wallet: CryptoAsset | null; onClose: () => void }

/** One wallet up close: balance, a QR to receive, the network warning, and the latest transfers. */
export function WalletCard({ wallet, onClose }: Props) {
  const primary = usePortfolio((s) => s.primaryCcy)
  const { prices, rates } = useNetWorth()
  const [transfers, setTransfers] = useState<Transfer[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isCopied, setIsCopied] = useState(false)

  useEffect(() => {
    if (!wallet?.address || !wallet.chain) return
    setTransfers(null)
    setError(null)
    if (!hasTransferHistory(wallet.chain)) return
    let isCurrent = true
    fetchTransfers(wallet.chain, wallet.address)
      .then((list) => isCurrent && setTransfers(list))
      .catch((e) => { console.warn('Transfers not loaded', e); if (isCurrent) setError(tr('Блокчейн не отдал историю. Открой её в обозревателе.')) })
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => { isCurrent = false; window.removeEventListener('keydown', onKey) }
  }, [wallet?.address, wallet?.chain, onClose])

  const copy = async () => {
    if (!wallet?.address) return
    try {
      await navigator.clipboard.writeText(wallet.address)
      setIsCopied(true)
      setTimeout(() => setIsCopied(false), COPIED_MS)
    } catch (e) {
      console.warn('Clipboard unavailable', e)
    }
  }

  const info = wallet?.chain ? CHAIN_INFO[wallet.chain] : null
  const usd = wallet ? valueAsset(wallet, prices, rates) : 0

  // Portal to <body>: the capital screen sits in its own stacking layer, under the phone's bottom tab bar.
  return createPortal(
    <AnimatePresence>
      {wallet?.address && wallet.chain && info && (
        <motion.div key="wallet" className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/60"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div role="dialog" aria-modal="true" aria-label={wallet.name} onClick={(e) => e.stopPropagation()}
            initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 16, opacity: 0 }} transition={{ duration: ENTER, ease: EASE }}
            className="tb-keep-border w-full sm:max-w-[560px] max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-white/[0.08] bg-[#121212] p-5 sm:p-6 shadow-2xl">
            <div className="flex items-baseline justify-between gap-4">
              <div className="min-w-0">
                <h2 className="truncate text-[18px] font-semibold text-white">{wallet.name}</h2>
                <p className="text-[13px] text-mute">{info.label}{wallet.syncedAt ? tr(', обновлён {0}', timeAgo(wallet.syncedAt)) : ''}</p>
              </div>
              <button type="button" onClick={onClose} className="text-[13px] text-mute hover:text-fg">{tr('Закрыть')}</button>
            </div>

            <p data-money className="mt-5 text-[34px] font-semibold leading-none text-white tabular-nums">
              {wallet.qty.toLocaleString(LOCALE, { maximumFractionDigits: 6 })} <span className="text-[20px] text-mute">{wallet.symbol}</span>
            </p>
            {(wallet.tokens ?? []).map((t) => (
              <p key={t.symbol} data-money className="mt-1 text-[16px] text-white/80 tabular-nums">{t.qty.toLocaleString(LOCALE, { maximumFractionDigits: 6 })} <span className="text-mute">{t.symbol}</span></p>
            ))}
            <p data-money className="mt-1.5 text-[14px] text-mute tabular-nums">{formatMoney(convert(usd, 'USD', primary, rates), primary)}</p>

            <section className="mt-6 grid gap-5 sm:grid-cols-[176px_1fr] items-start" aria-label={tr('Пополнить')}>
              <QrCode value={wallet.address} label={tr('QR-код адреса {0}', short(wallet.address))} />
              <div className="min-w-0">
                <p className="text-[14px] text-white">{tr('Пополнить')}</p>
                <p className="mt-1 text-[13px] leading-relaxed text-[var(--tb-accent)]">
                  {tr('Отправляй сюда только ')}{info.symbol}{tr(' в сети ')}{wallet.chain === 'tron' ? 'TRON (TRC-20)' : info.label}{tr('. Другая сеть или монета пропадут.')}
                </p>
                <p className="mt-3 break-all rounded-lg bg-white/[0.04] px-3 py-2 font-mono text-[12px] text-white/80">{wallet.address}</p>
                <div className="mt-3 flex flex-wrap gap-4 text-[13px]">
                  <button type="button" onClick={() => void copy()} className="text-white hover:text-[var(--tb-accent)]">{isCopied ? tr('Скопировано') : tr('Скопировать адрес')}</button>
                  <a href={explorerUrl(wallet.chain, wallet.address)} target="_blank" rel="noopener noreferrer" className="text-mute hover:text-fg">{tr('Открыть в обозревателе')}</a>
                </div>
              </div>
            </section>

            <section className="mt-7" aria-label={tr('Последние переводы')}>
              <h3 className="border-b border-line pb-2 text-[13px] text-mute">{tr('Последние переводы')}</h3>
              {!hasTransferHistory(wallet.chain) && (
                <p className="py-3 text-[13px] text-mute">{tr('Для этой сети историю смотри в обозревателе.')}</p>
              )}
              {hasTransferHistory(wallet.chain) && !transfers && !error && <p className="py-3 text-[13px] text-mute">{tr('Читаю блокчейн…')}</p>}
              {error && <p className="py-3 text-[13px] text-down">{error}</p>}
              {transfers?.length === 0 && <p className="py-3 text-[13px] text-mute">{tr('Переводов ещё не было.')}</p>}
              <ul className="divide-y divide-line">
                {transfers?.map((t) => {
                  const link = txUrl(wallet.chain!, t.id)
                  const isIn = t.amount >= 0
                  const body = (
                    <>
                      <span className="min-w-0">
                        <span className="block text-[13px] text-white">{isIn ? tr('Пришло') : tr('Ушло')}{t.counterparty ? ` ${isIn ? tr('от') : tr('на')} ${short(t.counterparty)}` : ''}</span>
                        <span className="block text-[12px] text-mute">{timeAgo(t.at)}</span>
                      </span>
                      <span data-money className={`text-[14px] tabular-nums ${isIn ? 'text-up' : 'text-down'}`}>
                        {isIn ? '+' : '−'}{Math.abs(t.amount).toLocaleString(LOCALE, { maximumFractionDigits: 6 })} {wallet.symbol}
                      </span>
                    </>
                  )
                  return (
                    <li key={t.id}>
                      {link
                        ? <a href={link} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between gap-4 py-3 hover:bg-white/[0.02]">{body}</a>
                        : <div className="flex items-center justify-between gap-4 py-3">{body}</div>}
                    </li>
                  )
                })}
              </ul>
            </section>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
