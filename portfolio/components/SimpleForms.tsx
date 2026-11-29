import { useState, type FormEvent } from 'react'
import { CURRENCIES, type Ccy, type CryptoAsset, type ManualAsset } from '../data/types'
import { Field, FormActions, INPUT_CLASS, parseOptional, parsePositive } from './Field'

type ManualProps = {
  kind: ManualAsset['kind']
  initial?: ManualAsset
  onSubmit: (a: ManualAsset) => void
  onCancel?: () => void
}

export function ManualForm({ kind, initial, onSubmit, onCancel }: ManualProps) {
  const [name, setName] = useState(initial?.name ?? '')
  const [ccy, setCcy] = useState<Ccy>(initial?.ccy ?? 'USD')
  const [value, setValue] = useState(initial ? String(initial.value) : '')
  const [invested, setInvested] = useState(initial?.invested ? String(initial.invested) : '')
  const [error, setError] = useState<string | null>(null)
  const tracksProfit = kind !== 'debt' && kind !== 'cash'

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return setError('Дай название')
    const v = parsePositive(value)
    if (v === null) return setError('Сумма должна быть больше нуля')
    const inv = tracksProfit ? parseOptional(invested) : undefined
    if (inv === null) return setError('«Вложил» должно быть числом не меньше нуля')
    setError(null)
    onSubmit({ id: initial?.id ?? '', kind, name: name.trim(), ccy, value: v, invested: inv || undefined, updatedAt: initial?.updatedAt ?? 0 })
  }

  return (
    <form onSubmit={submit} className="grid gap-6 sm:grid-cols-3" noValidate>
      <Field label="Название">{(id) => <input id={id} className={INPUT_CLASS} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
      <Field label="Валюта">
        {(id) => (
          <select id={id} className={INPUT_CLASS} value={ccy} onChange={(e) => setCcy(e.target.value as Ccy)}>
            {CURRENCIES.map((c) => (
              <option key={c} value={c} className="bg-bg">
                {c}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={tracksProfit ? 'Стоит сейчас' : 'Сумма'}>{(id) => <input id={id} className={INPUT_CLASS} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />}</Field>
      {tracksProfit && (
        <Field label="Вложил (необязательно)" hint="Сколько всего заплатил, в той же валюте. Включит подсчёт прибыли">
          {(id) => <input id={id} className={INPUT_CLASS} inputMode="decimal" value={invested} onChange={(e) => setInvested(e.target.value)} />}
        </Field>
      )}
      <FormActions error={error} onCancel={onCancel} />
    </form>
  )
}

type CryptoProps = { initial?: CryptoAsset; onSubmit: (a: CryptoAsset) => void; onCancel?: () => void }

export function CryptoForm({ initial, onSubmit, onCancel }: CryptoProps) {
  const [symbol, setSymbol] = useState(initial?.symbol ?? '')
  const [qty, setQty] = useState(initial ? String(initial.qty) : '')
  const [name, setName] = useState(initial?.name ?? '')
  const [invested, setInvested] = useState(initial?.invested ? String(initial.invested) : '')
  const [error, setError] = useState<string | null>(null)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const sym = symbol.trim().toUpperCase()
    if (!/^[A-Z0-9]{2,10}$/.test(sym)) return setError('Тикер вроде BTC, ETH, SOL')
    const q = parsePositive(qty)
    if (q === null) return setError('Количество больше нуля')
    const inv = parseOptional(invested)
    if (inv === null) return setError('«Вложил» должно быть числом не меньше нуля')
    setError(null)
    onSubmit({ ...initial, id: initial?.id ?? '', kind: 'crypto', symbol: sym, qty: q, name: name.trim() || sym, ccy: 'USD', invested: inv || undefined, updatedAt: initial?.updatedAt ?? 0 })
  }

  return (
    <form onSubmit={submit} className="grid gap-6 sm:grid-cols-3" noValidate>
      <Field label="Тикер">{(id) => <input id={id} className={INPUT_CLASS} value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="BTC" />}</Field>
      <Field label="Количество">{(id) => <input id={id} className={INPUT_CLASS} inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} />}</Field>
      <Field label="Где лежит" hint="холодный кошелёк, Binance…">{(id) => <input id={id} className={INPUT_CLASS} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
      <Field label="Вложил, $ (необязательно)" hint="Сколько всего заплатил за эти монеты">
        {(id) => <input id={id} className={INPUT_CLASS} inputMode="decimal" value={invested} onChange={(e) => setInvested(e.target.value)} />}
      </Field>
      <FormActions error={error} onCancel={onCancel} />
    </form>
  )
}
