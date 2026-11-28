import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import type { Asset, Kind } from '../data/types'
import { KIND_LABEL } from '../labels'
import { usePortfolio } from '../store'
import { useNetWorth } from '../useNetWorth'
import { convert, formatMoney } from '../domain/money'
import { fineGrams, METAL_LABEL, purityLabel } from '../domain/gold'
import { gainSincePurchase, valueAsset } from '../domain/valuation'
import { sfx } from '../sound/sfx'
import { MetalForm } from './MetalForm'
import { EASE, ENTER, MENU } from '../motion'
import { ApartmentForm } from './ApartmentForm'
import { CryptoForm, ManualForm } from './SimpleForms'

const TABS: Kind[] = ['metals', 'realEstate', 'crypto', 'cash', 'stocks', 'forex', 'vehicle', 'business', 'debt', 'other']
type Editing = { asset?: Asset } | null

export function AssetsScreen() {
  const [tab, setTab] = useState<Kind>('metals')
  const [editing, setEditing] = useState<Editing>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const assets = usePortfolio((s) => s.assets)
  const save = usePortfolio((s) => s.saveAsset)
  const remove = usePortfolio((s) => s.removeAsset)
  const primary = usePortfolio((s) => s.primaryCcy)
  const { prices, rates } = useNetWorth()
  const list = assets.filter((a) => a.kind === tab)

  const onSubmit = async (asset: Asset) => {
    try {
      await save(asset)
      sfx.play('saved')
      setEditing(null)
      setError(null)
    } catch (e) {
      console.error('Save failed', e)
      setError('Не сохранилось. Попробуй ещё раз.')
    }
  }

  const onRemove = async (id: string) => {
    try {
      await remove(id)
    } catch (e) {
      console.error('Remove failed', e)
      setError('Не удалилось.')
    } finally {
      setConfirmId(null)
    }
  }

  const switchTab = (k: Kind) => {
    setTab(k)
    setEditing(null)
  }

  const formFor = (asset?: Asset) => {
    const common = { onSubmit: (a: Asset) => void onSubmit(a), onCancel: () => setEditing(null) }
    if (tab === 'metals') return <MetalForm {...common} initial={asset?.kind === 'metals' ? asset : undefined} />
    if (tab === 'realEstate') return <ApartmentForm {...common} initial={asset?.kind === 'realEstate' ? asset : undefined} />
    if (tab === 'crypto') return <CryptoForm {...common} initial={asset?.kind === 'crypto' ? asset : undefined} />
    const manual = asset && asset.kind !== 'metals' && asset.kind !== 'realEstate' && asset.kind !== 'crypto' ? asset : undefined
    return <ManualForm {...common} kind={tab} initial={manual} />
  }

  return (
    <section className="mt-14" aria-label="Активы">
      <h2 className="text-lg font-semibold text-white">Активы</h2>
      <div className="mt-10 flex flex-wrap gap-x-6 gap-y-2 border-b border-line">
        {TABS.map((k) => (
          <button key={k} onClick={() => switchTab(k)} className="relative pb-3 text-sm">
            <span key={tab === k ? 'on' : 'off'} className={tab === k ? 'tb-chalk text-fg' : 'text-mute transition-colors hover:text-fg'}>{KIND_LABEL[k]}</span>
          </button>
        ))}
      </div>

      {tab === 'debt' && (
        <p className="mt-6 text-xs text-mute">Кредиты и займы вычитаются из капитала. Ипотеку указывай прямо в квартире.</p>
      )}
      {(tab === 'stocks' || tab === 'forex') && (
        <p className="mt-6 text-xs text-mute">Брокерские счета подтянутся сами, когда подключим IBKR. Пока можно вписать руками.</p>
      )}
      {error && <p role="alert" className="mt-6 text-sm text-down">{error}</p>}

      <ul className="mt-6 divide-y divide-line">
        <AnimatePresence initial={false}>
          {list.map((asset) => (
            <motion.li
              key={asset.id}
              layout
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: MENU, ease: EASE }}
              exit={{ opacity: 0 }}
              className="py-5"
            >
              {editing?.asset?.id === asset.id ? (
                formFor(asset)
              ) : (
                <div className="group grid grid-cols-[1fr_auto_auto] items-baseline gap-6">
                  <div>
                    <p>{asset.name}</p>
                    <p className="mt-1 text-xs text-mute">{describe(asset)}</p>
                  </div>
                  <AssetValue asset={asset} valueUsd={valueAsset(asset, prices, rates)} primary={primary} rates={rates} />
                  <span className="flex gap-4 text-xs">
                    {confirmId === asset.id ? (
                      <>
                        <button onClick={() => void onRemove(asset.id)} className="text-down">Удалить</button>
                        <button onClick={() => setConfirmId(null)} className="text-mute">Нет</button>
                      </>
                    ) : (
                      <>
                        <button onClick={() => setEditing({ asset })} className="text-mute hover:text-fg">Изменить</button>
                        <button onClick={() => setConfirmId(asset.id)} className="text-mute hover:text-down">Убрать</button>
                      </>
                    )}
                  </span>
                </div>
              )}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>

      <AnimatePresence mode="wait">
        {editing && !editing.asset ? (
          <motion.div key="form" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: ENTER, ease: EASE }} className="mt-8 border-t border-accent pt-8">
            {formFor()}
          </motion.div>
        ) : (
          <motion.button
            key="add"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            onClick={() => setEditing({})}
            className="mt-8 border-b border-accent pb-1 text-accent hover:text-fg hover:border-fg"
          >
            + {KIND_LABEL[tab]}
          </motion.button>
        )}
      </AnimatePresence>
    </section>
  )
}

function describe(asset: Asset): string {
  switch (asset.kind) {
    case 'metals': {
      const pure = fineGrams(asset.grams, asset.purity).toFixed(2)
      const where = asset.note ? `, ${asset.note}` : ''
      return `${METAL_LABEL[asset.metal]} ${purityLabel(asset.purity)}, ${asset.grams} г, чистого ${pure} г${where}`
    }
    case 'realEstate':
      return [
        formatMoney(asset.value, asset.ccy),
        asset.mortgage ? `ипотека ${formatMoney(asset.mortgage, asset.ccy)}` : null,
        asset.rent ? `аренда ${formatMoney(asset.rent, asset.ccy)} в месяц` : null,
        asset.address,
      ]
        .filter(Boolean)
        .join(', ')
    case 'crypto':
      return `${asset.qty} ${asset.symbol}`
    case 'debt':
      return `должен ${formatMoney(asset.value, asset.ccy)}`
    default:
      return formatMoney(asset.value, asset.ccy)
  }
}

type AssetValueProps = { asset: Asset; valueUsd: number; primary: 'USD' | 'TJS'; rates: Parameters<typeof convert>[3] }

function AssetValue({ asset, valueUsd, primary, rates }: AssetValueProps) {
  const gain = gainSincePurchase(asset, valueUsd)
  return (
    <span className="flex flex-col items-end">
      <span className="num">{formatMoney(convert(valueUsd, 'USD', primary, rates), primary)}</span>
      {gain && (
        <span className={`num mt-1 text-[11px] ${gain.usd >= 0 ? 'text-up' : 'text-down'}`}>
          <span className="tb-chalk-hover">
            {gain.usd >= 0 ? '+' : '-'}
            {formatMoney(Math.abs(convert(gain.usd, 'USD', primary, rates)), primary)}, {gain.pct >= 0 ? '+' : ''}
            {(gain.pct * 100).toFixed(1)}% с покупки
          </span>
        </span>
      )}
    </span>
  )
}
