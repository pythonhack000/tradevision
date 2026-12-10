import { LOCALE, tr } from '../../utils/i18n'
import { useEffect, useState, type FormEvent } from 'react'
import type { Asset, Coin, CryptoAsset, ManualAsset } from '../data/types'
import { CHAIN_INFO, fetchTransfers, hasTransferHistory, type Transfer } from '../data/walletService'
import { assetDayChange } from '../domain/dayChange'
import { formatMoney } from '../domain/money'
import { KIND_LABEL, timeAgo } from '../labels'
import { sfx } from '../sound/sfx'
import { usePortfolio } from '../store'
import { QrCode } from './QrCode'

const COPIED_MS = 1500
const TRANSFERS_ON_CARD = 2
const QR_PX = 88
const LINK = 'text-left underline-offset-4 hover:underline'

export type Money = { asset: Asset; usd: number }
type Wallet = CryptoAsset & Required<Pick<CryptoAsset, 'address' | 'chain'>>
type Props = { card: Money; isPulled: boolean; onOpen: (wallet: CryptoAsset) => void; onFind: (asset: Asset) => void }

const shorten = (a: string) => (a.length > 14 ? `${a.slice(0, 5)}…${a.slice(-5)}` : a)
const coinText = ({ qty, symbol }: Coin) => `${qty.toLocaleString(LOCALE, { maximumFractionDigits: qty >= 1 ? 2 : 6 })} ${symbol}`
const isWallet = (a: Asset): a is Wallet => a.kind === 'crypto' && Boolean(a.address && a.chain)

/** The latest transfers, read when the card is pulled out; null while reading. */
function useTransfers(wallet: Wallet): Transfer[] | 'failed' | null {
  const [transfers, setTransfers] = useState<Transfer[] | 'failed' | null>(null)
  const { chain, address, qty } = wallet
  useEffect(() => {
    let isCurrent = true
    fetchTransfers(chain, address)
      .then((list) => { if (isCurrent) setTransfers(list) })
      .catch((error: unknown) => {
        console.warn('Transfers not loaded', error)
        if (isCurrent) setTransfers('failed')
      })
    return () => { isCurrent = false }
  }, [chain, address, qty])
  return transfers
}

function LastTransfers({ wallet }: { wallet: Wallet }) {
  const transfers = useTransfers(wallet)
  if (transfers === null) return <p className="text-[12px] opacity-70">{tr('Читаю переводы…')}</p>
  if (transfers === 'failed') return <p className="text-[12px] opacity-70">{tr('Переводы не прочитались')}</p>
  if (!transfers.length) return <p className="text-[12px] opacity-70">{tr('Переводов ещё не было.')}</p>
  return (
    <ul className="space-y-0.5 text-[12px]">
      {transfers.slice(0, TRANSFERS_ON_CARD).map((t) => (
        <li key={t.id} className="truncate">
          <span data-money className="font-medium">{t.amount >= 0 ? '+' : '−'}{coinText({ qty: Math.abs(t.amount), symbol: wallet.symbol })}</span>
          <span className="opacity-70"> {timeAgo(t.at)}</span>
        </li>
      ))}
    </ul>
  )
}

function WalletFace({ wallet, isPulled, onOpen }: { wallet: Wallet; isPulled: boolean; onOpen: Props['onOpen'] }) {
  const [isCopied, setIsCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(wallet.address)
      setIsCopied(true)
      setTimeout(() => setIsCopied(false), COPIED_MS)
    } catch (error) {
      console.warn('Clipboard unavailable', error)
    }
  }
  return (
    <div className="flex items-end justify-between gap-4">
      <div className="min-w-0">
        {isPulled && hasTransferHistory(wallet.chain) && <LastTransfers wallet={wallet} />}
        <p className="mt-2 truncate text-[12px] opacity-70">{shorten(wallet.address)}</p>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] font-medium">
          <button type="button" onClick={() => void copy()} className={LINK}>{isCopied ? tr('Скопировано') : tr('Скопировать')}</button>
          <button type="button" data-sfx="open" onClick={() => onOpen(wallet)} className={LINK}>{tr('Все переводы')}</button>
        </div>
      </div>
      {isPulled && <span className="shrink-0"><QrCode value={wallet.address} size={QR_PX} label={tr('QR-код адреса {0}', shorten(wallet.address))} /></span>}
    </div>
  )
}

/** Put money in or take it out without opening the form. */
function CashFace({ asset }: { asset: ManualAsset }) {
  const save = usePortfolio((s) => s.saveAsset)
  const [raw, setRaw] = useState('')
  const [error, setError] = useState<string | null>(null)
  const amount = Number(raw.replace(/\s/g, '').replace(',', '.'))

  const change = async (sign: 1 | -1) => {
    if (!Number.isFinite(amount) || amount <= 0) return setError(tr('Впиши сумму числом'))
    if (sign < 0 && amount > asset.value) return setError(tr('Тут столько нет'))
    try {
      await save({ ...asset, value: Math.round((asset.value + sign * amount) * 100) / 100 })
      setRaw('')
      setError(null)
      sfx.play('saved')
    } catch (e) {
      console.error('Card not saved', e)
      setError(tr('Не сохранилось, попробуй ещё раз'))
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void change(-1)
  }
  return (
    <form onSubmit={submit}>
      <p role={error ? 'alert' : undefined} className="mb-1 text-[12px] opacity-70">{error ?? tr('Потратил или получил? Впиши сумму в {0}', asset.ccy)}</p>
      <div className="flex items-center gap-4 text-[13px] font-medium">
        <input value={raw} onChange={(e) => { setRaw(e.target.value); setError(null) }} inputMode="decimal" placeholder="0" aria-label={tr('Сумма')}
          className="tb-hand w-24 min-w-0 rounded-none border-0 border-b-2 border-current bg-transparent text-[28px] leading-none outline-none placeholder:text-current placeholder:opacity-40" />
        <button type="submit" className={LINK}>{tr('Потратил')}</button>
        <button type="button" onClick={() => void change(1)} className={LINK}>{tr('Получил')}</button>
      </div>
    </form>
  )
}

/** What a card shows once it is out of the pocket. */
export function CardFace({ card: { asset, usd }, isPulled, onOpen, onFind }: Props) {
  const day = assetDayChange(asset, usePortfolio((s) => s.crypto))
  const money = (n: number) => formatMoney(n, 'USD')
  const extras = asset.kind === 'crypto' ? asset.tokens ?? [] : []
  const isCash = asset.kind === 'cash' || asset.kind === 'forex' || asset.kind === 'stocks'
  const place = isWallet(asset) ? CHAIN_INFO[asset.chain].label : KIND_LABEL[asset.kind]
  return (
    <div inert={!isPulled} className={`flex flex-1 flex-col justify-between px-5 pb-4 transition-opacity ${isPulled ? '' : 'opacity-0'}`}>
      <div>
        <p data-money className="tb-hand truncate pr-3 text-[40px] leading-none">
          {asset.kind === 'crypto' ? coinText(asset) : 'value' in asset ? formatMoney(asset.value, asset.ccy) : money(usd)}
        </p>
        <p className="mt-1.5 truncate text-[12px] opacity-80">
          {extras.length > 0 ? <span data-money>{tr('и ещё {0}', extras.map(coinText).join(', '))}</span> : place}
          {day && Math.abs(day.usd) >= 0.5 && <span data-money>, {day.usd >= 0 ? '+' : '−'}{money(Math.abs(day.usd))}{tr(' за сутки')}</span>}
        </p>
      </div>
      {isWallet(asset) ? <WalletFace wallet={asset} isPulled={isPulled} onOpen={onOpen} />
        : isCash ? <CashFace asset={asset as ManualAsset} />
          : <button type="button" onClick={() => onFind(asset)} className={`${LINK} w-fit text-[13px] font-medium`}>{tr('Изменить')}</button>}
    </div>
  )
}
