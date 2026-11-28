import { useState, type FormEvent } from 'react'
import type { GoldAsset, Purity } from '../data/types'
import { Field, FormActions, INPUT_CLASS, parseOptional, parsePositive } from './Field'

/** Array, not object: integer-like keys ('999') would otherwise jump ahead of '24K'. */
const PURITY_LIST: readonly [string, Purity][] = [
  ['24K', { karat: 24 }],
  ['22K', { karat: 22 }],
  ['21K', { karat: 21 }],
  ['18K', { karat: 18 }],
  ['14K', { karat: 14 }],
  ['999', { fineness: 999 }],
  ['958', { fineness: 958 }],
  ['750', { fineness: 750 }],
  ['585', { fineness: 585 }],
  ['375', { fineness: 375 }],
]
const PURITIES: Record<string, Purity> = Object.fromEntries(PURITY_LIST)

function purityKey(p: Purity): string {
  return 'karat' in p ? `${p.karat}K` : String(p.fineness)
}

type Props = { initial?: GoldAsset; onSubmit: (a: GoldAsset) => void; onCancel?: () => void }

export function GoldForm({ initial, onSubmit, onCancel }: Props) {
  const [name, setName] = useState(initial?.name ?? '')
  const [grams, setGrams] = useState(initial ? String(initial.grams) : '')
  const [purity, setPurity] = useState(initial ? purityKey(initial.purity) : '999')
  const [paid, setPaid] = useState(initial?.purchasePrice ? String(initial.purchasePrice) : '')
  const [note, setNote] = useState(initial?.note ?? '')
  const [error, setError] = useState<string | null>(null)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const g = parsePositive(grams)
    if (g === null) return setError('Граммы должны быть больше нуля')
    const purchasePrice = parseOptional(paid)
    if (purchasePrice === null) return setError('Цена покупки — число не меньше нуля')
    setError(null)
    onSubmit({
      id: initial?.id ?? '',
      kind: 'gold',
      name: name.trim() || `Золото ${purity}`,
      ccy: 'USD',
      grams: g,
      purity: PURITIES[purity],
      purchasePrice,
      note: note.trim() || undefined,
      updatedAt: initial?.updatedAt ?? 0,
    })
  }

  return (
    <form onSubmit={submit} className="grid gap-6 sm:grid-cols-2" noValidate>
      <Field label="Название">{(id) => <input id={id} className={INPUT_CLASS} value={name} onChange={(e) => setName(e.target.value)} placeholder="Слиток 100 г" />}</Field>
      <Field label="Граммы">{(id) => <input id={id} className={INPUT_CLASS} inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value)} placeholder="100" />}</Field>
      <Field label="Проба" hint="Карат или проба — пересчитаю в чистое золото">
        {(id) => (
          <select id={id} className={INPUT_CLASS} value={purity} onChange={(e) => setPurity(e.target.value)}>
            {PURITY_LIST.map(([k]) => (
              <option key={k} value={k} className="bg-bg">
                {k}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label="Цена покупки, $ (необязательно)">{(id) => <input id={id} className={INPUT_CLASS} inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} />}</Field>
      <Field label="Где лежит">{(id) => <input id={id} className={INPUT_CLASS} value={note} onChange={(e) => setNote(e.target.value)} placeholder="сейф дома" />}</Field>
      <FormActions error={error} onCancel={onCancel} />
    </form>
  )
}
