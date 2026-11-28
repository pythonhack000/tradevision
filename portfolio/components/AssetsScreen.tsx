import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import type { Asset, Kind } from '../data/types'
import { KIND_LABEL } from '../labels'
import { usePortfolio } from '../store'
import { useNetWorth } from '../useNetWorth'
import { convert, formatMoney } from '../domain/money'
import { fineGrams } from '../domain/gold'
import { valueAsset } from '../domain/valuation'
import { sfx } from '../sound/sfx'
import { GoldForm } from './GoldForm'
import { ApartmentForm } from './ApartmentForm'
import { CryptoForm, ManualForm } from './SimpleForms'

const TABS: Kind[] = ['gold', 'realEstate', 'crypto', 'cash', 'stocks', 'forex', 'other']
type Editing = { asset?: Asset } | null

export function AssetsScreen() {
  const [tab, setTab] = useState<Kind>('gold')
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
      sfx.play('move')
    } catch (e) {
      console.error('Remove failed', e)
      setError('Не удалилось.')
    } finally {
      setConfirmId(null)
    }
  }

  const switchTab = (k: Kind) => {
    sfx.play('move')
    setTab(k)
    setEditing(null)
  }

  const formFor = (asset?: Asset) => {
    const common = { onSubmit: (a: Asset) => void onSubmit(a), onCancel: () => setEditing(null) }
    if (tab === 'gold') return <GoldForm {...common} initial={asset?.kind === 'gold' ? asset : undefined} />
    if (tab === 'realEstate') return <ApartmentForm {...common} initial={asset?.kind === 'realEstate' ? asset : undefined} />
    if (tab === 'crypto') return <CryptoForm {...common} initial={asset?.kind === 'crypto' ? asset : undefined} />
    const manual = asset && asset.kind !== 'gold' && asset.kind !== 'realEstate' && asset.kind !== 'crypto' ? asset : undefined
    return <ManualForm {...common} kind={tab} initial={manual} />
  }

  return (
    <section className="mt-14" aria-label="Активы">
      <h2 className="text-lg font-semibold text-white">Активы</h2>
      <div className="mt-10 flex flex-wrap gap-x-6 gap-y-2 border-b border-line">
        {TABS.map((k) => (
          <button key={k} onClick={() => switchTab(k)} className="relative pb-3 text-sm">
            <span className={tab === k ? 'text-fg' : 'text-mute hover:text-fg'}>{KIND_LABEL[k]}</span>
            {tab === k && <motion.span layoutId="asset-tab" className="absolute inset-x-0 -bottom-px h-px bg-accent" />}
          </button>
        ))}
      </div>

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
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 12 }}
              className="py-5"
            >
              {editing?.asset?.id === asset.id ? (
                formFor(asset)
              ) : (
                <div className="grid grid-cols-[1fr_auto_auto] items-baseline gap-6">
                  <div>
                    <p>{asset.name}</p>
                    <p className="mt-1 text-xs text-mute">{describe(asset)}</p>
                  </div>
                  <span className="num">{formatMoney(convert(valueAsset(asset, prices, rates), 'USD', primary, rates), primary)}</span>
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
          <motion.div key="form" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-8 border-t border-accent pt-8">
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
    case 'gold': {
      const p = 'karat' in asset.purity ? `${asset.purity.karat}K` : `${asset.purity.fineness}`
      return `${asset.grams} г · ${p} · ${fineGrams(asset.grams, asset.purity).toFixed(2)} г чистого${asset.note ? ` · ${asset.note}` : ''}`
    }
    case 'realEstate':
      return [
        formatMoney(asset.value, asset.ccy),
        asset.mortgage ? `ипотека ${formatMoney(asset.mortgage, asset.ccy)}` : null,
        asset.rent ? `аренда ${formatMoney(asset.rent, asset.ccy)}/мес` : null,
        asset.address,
      ]
        .filter(Boolean)
        .join(' · ')
    case 'crypto':
      return `${asset.qty} ${asset.symbol}`
    default:
      return formatMoney(asset.value, asset.ccy)
  }
}
