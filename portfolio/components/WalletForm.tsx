import { tr } from '../../utils/i18n'
import { useState, type FormEvent } from 'react'
import { usePortfolio } from '../store'
import { CHAIN_INFO, detectChain } from '../data/walletService'
import { INPUT_CLASS } from './Field'

const ERRORS: Record<string, string> = {
  unknown_address: tr('Это не похоже на адрес Bitcoin, Ethereum, Solana, TON или USDT в сети TRON.'),
  duplicate_address: tr('Этот кошелёк уже добавлен.'),
}

/** Add a wallet by public address; the chain is recognised while typing and the balance read on save. */
export function WalletForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const addWallet = usePortfolio((s) => s.addWallet)
  const [address, setAddress] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isBusy, setIsBusy] = useState(false)
  const chain = detectChain(address)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setIsBusy(true)
    setError(null)
    try {
      await addWallet(address, name)
      onDone()
    } catch (err) {
      const code = err instanceof Error ? err.message : ''
      setError(ERRORS[code] ?? tr('Блокчейн не ответил. Проверь адрес или попробуй через минуту.'))
    } finally {
      setIsBusy(false)
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4" noValidate>
      <div>
        <label htmlFor="wallet-address" className="text-[12px] text-mute">{tr('Публичный адрес')}</label>
        <input id="wallet-address" value={address} onChange={(e) => setAddress(e.target.value)} spellCheck={false} autoFocus
          placeholder={tr('T…, bc1…, 0x…, UQ… или Solana')} className={`${INPUT_CLASS} mt-1 font-mono text-[13px]`} />
        <p className={`mt-1.5 h-4 text-[12px] ${chain ? 'text-[var(--tb-accent)]' : 'text-mute'}`}>
          {address.trim() ? (chain ? CHAIN_INFO[chain].label : tr('Сеть не распознана')) : tr('Ключи и сид-фразы сюда никогда не вводятся')}
        </p>
      </div>
      <div>
        <label htmlFor="wallet-name" className="text-[12px] text-mute">{tr('Название, необязательно')}</label>
        <input id="wallet-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={tr('Например, холодный или Binance')}
          className={`${INPUT_CLASS} mt-1`} />
      </div>
      {error && <p role="alert" className="text-[13px] text-down">{error}</p>}
      <div className="flex items-center gap-3 pt-1">
        <button type="submit" disabled={!chain || isBusy} className="rounded-lg bg-white px-4 py-2 text-[13px] font-medium text-black disabled:opacity-30">
          {isBusy ? tr('Читаю баланс…') : tr('Добавить кошелёк')}
        </button>
        <button type="button" onClick={onCancel} className="text-[13px] text-mute hover:text-fg">{tr('Назад')}</button>
      </div>
    </form>
  )
}
