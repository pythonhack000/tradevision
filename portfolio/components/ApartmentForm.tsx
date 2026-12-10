import { tr } from '../../utils/i18n'
import { useState, type FormEvent } from 'react'
import type { ApartmentAsset, Ccy } from '../data/types'
import { Field, FormActions, INPUT_CLASS, parseOptional, parsePositive } from './Field'

type Props = { initial?: ApartmentAsset; onSubmit: (a: ApartmentAsset) => void; onCancel?: () => void }
const CCYS: Ccy[] = ['TJS', 'USD']

export function ApartmentForm({ initial, onSubmit, onCancel }: Props) {
  const [name, setName] = useState(initial?.name ?? '')
  const [address, setAddress] = useState(initial?.address ?? '')
  const [area, setArea] = useState(initial?.areaM2 ? String(initial.areaM2) : '')
  const [ccy, setCcy] = useState<Ccy>(initial?.ccy ?? 'TJS')
  const [value, setValue] = useState(initial ? String(initial.value) : '')
  const [mortgage, setMortgage] = useState(initial?.mortgage ? String(initial.mortgage) : '')
  const [rent, setRent] = useState(initial?.rent ? String(initial.rent) : '')
  const [paid, setPaid] = useState(initial?.invested ? String(initial.invested) : '')
  const [error, setError] = useState<string | null>(null)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return setError(tr('Назови квартиру'))
    const v = parsePositive(value)
    if (v === null) return setError(tr('Стоимость должна быть больше нуля'))
    const m = parseOptional(mortgage)
    const r = parseOptional(rent)
    const a = parseOptional(area)
    const p = parseOptional(paid)
    if (m === null || r === null || a === null || p === null) return setError(tr('Ипотека, аренда, площадь и цена покупки — числа не меньше нуля'))
    setError(null)
    onSubmit({
      id: initial?.id ?? '',
      kind: 'realEstate',
      name: name.trim(),
      address: address.trim() || undefined,
      areaM2: a,
      ccy,
      value: v,
      mortgage: m,
      rent: r,
      invested: p || undefined,
      updatedAt: initial?.updatedAt ?? 0,
    })
  }

  return (
    <form onSubmit={submit} className="grid gap-6 sm:grid-cols-2" noValidate>
      <Field label={tr('Название')}>{(id) => <input id={id} className={INPUT_CLASS} value={name} onChange={(e) => setName(e.target.value)} placeholder={tr('Квартира на Рудаки')} />}</Field>
      <Field label={tr('Адрес')}>{(id) => <input id={id} className={INPUT_CLASS} value={address} onChange={(e) => setAddress(e.target.value)} />}</Field>
      <Field label={tr('Валюта оценки')}>
        {(id) => (
          <select id={id} className={INPUT_CLASS} value={ccy} onChange={(e) => setCcy(e.target.value as Ccy)}>
            {CCYS.map((c) => (
              <option key={c} value={c} className="bg-bg">
                {c}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={tr('Стоимость')} hint={tr('Оценку обновляешь сам, когда захочешь')}>{(id) => <input id={id} className={INPUT_CLASS} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />}</Field>
      <Field label={tr('Остаток ипотеки')}>{(id) => <input id={id} className={INPUT_CLASS} inputMode="decimal" value={mortgage} onChange={(e) => setMortgage(e.target.value)} placeholder="0" />}</Field>
      <Field label={tr('Аренда в месяц')} hint={tr('Для справки, в капитал не входит')}>{(id) => <input id={id} className={INPUT_CLASS} inputMode="decimal" value={rent} onChange={(e) => setRent(e.target.value)} />}</Field>
      <Field label={tr('Купил за (необязательно)')} hint={tr('В валюте оценки. Покажет, сколько квартира подорожала')}>{(id) => <input id={id} className={INPUT_CLASS} inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} />}</Field>
      <Field label={tr('Площадь, м²')}>{(id) => <input id={id} className={INPUT_CLASS} inputMode="decimal" value={area} onChange={(e) => setArea(e.target.value)} />}</Field>
      <FormActions error={error} onCancel={onCancel} />
    </form>
  )
}
