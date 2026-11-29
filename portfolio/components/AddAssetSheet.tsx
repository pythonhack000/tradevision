import { createPortal } from 'react-dom'
import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import type { Asset, Kind } from '../data/types'
import { usePortfolio } from '../store'
import { sfx } from '../sound/sfx'
import { EASE, ENTER } from '../motion'
import { AssetForm } from './AssetForm'
import { WalletForm } from './WalletForm'

type Choice = Kind | 'wallet'

const CHOICES: { id: Choice; title: string; hint: string }[] = [
  { id: 'wallet', title: 'Кошелёк по адресу', hint: 'Баланс сам из блокчейна: USDT TRON, BTC, ETH, SOL, TON' },
  { id: 'crypto', title: 'Крипта вручную', hint: 'Монеты на бирже, количество руками' },
  { id: 'cash', title: 'Наличные и счета', hint: 'Доллары, сомони, рубли, евро' },
  { id: 'metals', title: 'Металлы', hint: 'Золото и серебро в граммах, цена сама' },
  { id: 'realEstate', title: 'Недвижимость', hint: 'Квартира, дом, ипотека' },
  { id: 'stocks', title: 'Акции', hint: 'Брокерский счёт' },
  { id: 'business', title: 'Бизнес', hint: 'Доля в деле по оценке' },
  { id: 'vehicle', title: 'Транспорт', hint: 'Машина по рыночной цене' },
  { id: 'forex', title: 'Валюта', hint: 'Валютные позиции' },
  { id: 'other', title: 'Другое', hint: 'Всё, что стоит денег' },
  { id: 'debt', title: 'Долг', hint: 'Кредиты и займы, вычитаются из капитала' },
]

type Props = { isOpen: boolean; onClose: () => void; initialChoice?: Choice | null }

/** One place to add anything: pick what it is, fill one short form. */
export function AddAssetSheet({ isOpen, onClose, initialChoice = null }: Props) {
  const save = usePortfolio((s) => s.saveAsset)
  const [choice, setChoice] = useState<Choice | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen) return
    setChoice(initialChoice)
    setError(null)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isOpen, onClose, initialChoice])

  const done = () => {
    sfx.play('saved')
    onClose()
  }

  const submit = async (asset: Asset) => {
    try {
      await save(asset)
      done()
    } catch (e) {
      console.error('Save failed', e)
      setError('Не сохранилось. Попробуй ещё раз.')
    }
  }

  const picked = CHOICES.find((c) => c.id === choice)

  // Portal to <body>: the capital screen sits in its own stacking layer, under the phone's bottom tab bar.
  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div key="sheet" className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/60"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div role="dialog" aria-modal="true" aria-label="Добавить в капитал" onClick={(e) => e.stopPropagation()}
            initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 16, opacity: 0 }} transition={{ duration: ENTER, ease: EASE }}
            className="tb-keep-border w-full sm:max-w-[640px] max-h-[88vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-white/[0.08] bg-[#121212] p-5 sm:p-6 shadow-2xl">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="text-[18px] font-semibold text-white">{picked ? picked.title : 'Что добавляем?'}</h2>
              <button type="button" onClick={onClose} aria-label="Закрыть" className="text-[13px] text-mute hover:text-fg">Закрыть</button>
            </div>
            {picked && <p className="mt-1 text-[13px] text-mute">{picked.hint}</p>}

            {!choice && (
              <ul className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {CHOICES.map((c) => (
                  <li key={c.id}>
                    <button type="button" onClick={() => setChoice(c.id)}
                      className={`w-full h-full rounded-xl px-4 py-3 text-left transition-colors ${c.id === 'wallet' ? 'tb-keep-border border border-[var(--tb-accent)] bg-[var(--tb-accent)]/[0.06] hover:bg-[var(--tb-accent)]/[0.12]' : 'bg-white/[0.04] hover:bg-white/[0.08]'}`}>
                      <span className={`block text-[14px] ${c.id === 'wallet' ? 'text-[var(--tb-accent)]' : 'text-white'}`}>{c.title}</span>
                      <span className="mt-0.5 block text-[12px] text-mute leading-snug">{c.hint}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {choice && (
              <div className="mt-6">
                {choice === 'wallet'
                  ? <WalletForm onDone={done} onCancel={() => setChoice(null)} />
                  : <AssetForm kind={choice} onSubmit={(a) => void submit(a)} onCancel={() => setChoice(null)} />}
                {error && <p role="alert" className="mt-3 text-[13px] text-down">{error}</p>}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

