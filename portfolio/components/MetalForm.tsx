import { tr } from '../../utils/i18n'
import React, { useState, type FormEvent } from 'react'
import { METALS, type Metal, type MetalAsset } from '../data/types'
import { METAL_LABEL, PURITY_OPTIONS, purityLabel } from '../domain/gold'
import { Field, FormActions, INPUT_CLASS, parseOptional, parsePositive } from './Field'

type Props = { initial?: MetalAsset; onSubmit: (a: MetalAsset) => void; onCancel?: () => void }

export function MetalForm({ initial, onSubmit, onCancel }: Props) {
  const [metal, setMetal] = useState<Metal>(initial?.metal ?? 'XAU')
  const [name, setName] = useState(initial?.name ?? '')
  const [grams, setGrams] = useState(initial ? String(initial.grams) : '')
  const [purity, setPurity] = useState(initial ? purityLabel(initial.purity) : PURITY_OPTIONS.XAU[0].label)
  const [paid, setPaid] = useState(initial?.purchasePrice ? String(initial.purchasePrice) : '')
  const [note, setNote] = useState(initial?.note ?? '')
  const [error, setError] = useState<string | null>(null)
  const options = PURITY_OPTIONS[metal]

  const pickMetal = (next: Metal) => {
    setMetal(next)
    if (!PURITY_OPTIONS[next].some((o) => o.label === purity)) setPurity(PURITY_OPTIONS[next][0].label)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const g = parsePositive(grams)
    if (g === null) return setError(tr('Граммы должны быть больше нуля'))
    const purchasePrice = parseOptional(paid)
    if (purchasePrice === null) return setError(tr('Цена покупки должна быть числом не меньше нуля'))
    const chosen = options.find((o) => o.label === purity) ?? options[0]
    setError(null)
    onSubmit({
      id: initial?.id ?? '',
      kind: 'metals',
      metal,
      name: name.trim() || `${METAL_LABEL[metal]} ${chosen.label}`,
      ccy: 'USD',
      grams: g,
      purity: chosen.purity,
      purchasePrice,
      note: note.trim() || undefined,
      updatedAt: initial?.updatedAt ?? 0,
    })
  }

  return (
    <form onSubmit={submit} className="grid gap-6 sm:grid-cols-2" noValidate>
      <div className="col-span-full flex flex-wrap gap-2" role="radiogroup" aria-label={tr('Металл')}>
        {METALS.map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={metal === m}
            data-sfx="move"
            onClick={() => pickMetal(m)}
            className={`tb-chip ${metal === m ? 'is-active' : ''}`}
          >
            {METAL_LABEL[m]}
          </button>
        ))}
      </div>
      <Field label={tr('Название')}>
        {(id) => <input id={id} className={INPUT_CLASS} value={name} onChange={(e) => setName(e.target.value)} placeholder={tr('{0}, слиток', METAL_LABEL[metal])} />}
      </Field>
      <Field label={tr('Граммы')}>
        {(id) => <input id={id} className={INPUT_CLASS} inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value)} placeholder="100" />}
      </Field>
      <Field label={tr('Проба')} hint={tr('Пересчитаю в чистый металл')}>
        {(id) => (
          <select id={id} className={INPUT_CLASS} value={purity} onChange={(e) => setPurity(e.target.value)}>
            {options.map((o) => (
              <option key={o.label} value={o.label} className="bg-black">
                {o.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={tr('Цена покупки, $ (необязательно)')}>
        {(id) => <input id={id} className={INPUT_CLASS} inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} />}
      </Field>
      <Field label={tr('Где лежит')}>
        {(id) => <input id={id} className={INPUT_CLASS} value={note} onChange={(e) => setNote(e.target.value)} placeholder={tr('сейф дома')} />}
      </Field>
      <FormActions error={error} onCancel={onCancel} />
    </form>
  )
}
