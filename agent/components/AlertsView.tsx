import { LOCALE, tr } from '../../utils/i18n'
import { useMemo, useState } from 'react'
import { useAlerts, type AgentAlert } from '../alerts'
import { formatPrice } from '../format'
import { firstPrice } from '../localAgent'
import { TelegramLink } from './TelegramLink'

type Props = { symbol: string; price: number }

/** Distance at which the closeness bar is empty; closer levels fill it. */
const FAR_PCT = 10
const FIRED_SHOWN = 8

function when(ts: number): string {
  return new Date(ts).toLocaleString(LOCALE, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

/** Signed percent from the current price to the alert level, or null for symbols not on screen. */
function distancePct(a: AgentAlert, symbol: string, price: number): number | null {
  if (a.symbol !== symbol || price <= 0) return null
  return ((a.targetPrice - price) / price) * 100
}

function AlertRow({ alert, distance, onRemove }: { alert: AgentAlert; distance: number | null; onRemove: () => void }) {
  const closeness = distance === null ? 0 : Math.max(0, 1 - Math.abs(distance) / FAR_PCT)
  return (
    <li className="group py-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-white/85 tabular-nums">
          {alert.symbol} {alert.condition === 'above' ? tr('выше') : tr('ниже')} {formatPrice(alert.targetPrice)}
        </span>
        <span className="flex items-baseline gap-3">
          {distance !== null && (
            <span className="text-[11px] text-white/45 tabular-nums">{distance > 0 ? '+' : '−'}{Math.abs(distance).toFixed(1)}%</span>
          )}
          <button type="button" onClick={onRemove} className="text-[11px] text-white/25 hover:text-white/70">{tr('Удалить')}</button>
        </span>
      </div>
      {distance !== null && (
        <div className="mt-1.5 h-[2px] rounded-full bg-white/[0.06]" aria-hidden="true">
          <div className="h-full rounded-full bg-[var(--tb-accent)] transition-[width] duration-500" style={{ width: `${closeness * 100}%` }} />
        </div>
      )}
      {alert.note && <p className="mt-1 text-[12px] leading-snug text-white/45">{alert.note}</p>}
    </li>
  )
}

export function AlertsView({ symbol, price }: Props) {
  const alerts = useAlerts((s) => s.alerts)
  const add = useAlerts((s) => s.add)
  const remove = useAlerts((s) => s.remove)
  const [level, setLevel] = useState('')
  const [note, setNote] = useState('')

  const active = useMemo(() => alerts
    .filter((a) => a.isActive)
    .map((a) => ({ alert: a, distance: distancePct(a, symbol, price) }))
    .sort((x, y) => (x.distance === null ? 1 : y.distance === null ? -1 : Math.abs(x.distance) - Math.abs(y.distance))),
  [alerts, symbol, price])
  const fired = alerts.filter((a) => !a.isActive).sort((a, b) => (b.triggeredAt ?? 0) - (a.triggeredAt ?? 0)).slice(0, FIRED_SHOWN)

  const parsedLevel = firstPrice(level)
  const save = () => {
    if (!parsedLevel || price <= 0) return
    add({
      symbol, targetPrice: parsedLevel, condition: parsedLevel >= price ? 'above' : 'below', source: 'user',
      note: note.trim() || undefined, basePrice: price,
    })
    setLevel('')
    setNote('')
  }

  return (
    <div className="flex-1 overflow-y-auto px-4 py-4 space-y-6 scrollbar-thin text-[13px]">
      <TelegramLink />

      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); save() }}>
        <div className="flex gap-2">
          <input value={level} onChange={(e) => setLevel(e.target.value)} inputMode="decimal" aria-label={tr('Цена алерта')}
            placeholder={price > 0 ? tr('Цена, сейчас {0}', formatPrice(price)) : tr('Цена')}
            className="w-0 flex-1 rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-white/85 placeholder:text-white/25 focus:border-white/25 focus:outline-none tabular-nums" />
          <button type="submit" data-sfx="toggle" disabled={!parsedLevel || price <= 0}
            className="rounded-lg bg-white px-3 text-[12px] font-medium text-black disabled:opacity-20">
            {parsedLevel && price > 0 ? (parsedLevel >= price ? tr('Выше') : tr('Ниже')) : tr('Поставить')}
          </button>
        </div>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} aria-label={tr('Зачем этот алерт')}
          placeholder={tr('Зачем: что делать, когда сработает')}
          className="w-full rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-white/85 placeholder:text-white/25 focus:border-white/25 focus:outline-none" />
      </form>

      <section>
        <div className="mb-1 flex items-center justify-between text-[12px] text-white/40">
          <h3>{tr('Ждут, ')}{active.length}</h3>
          {active.length > 1 && (
            <button type="button" onClick={() => active.forEach(({ alert }) => remove(alert.id))} className="hover:text-white/80">{tr('Снять все')}</button>
          )}
        </div>
        {active.length === 0 && (
          <p className="py-2 text-white/35 leading-relaxed">{tr('Пусто. Поставь цену выше или скажи ИИ в чате «поставь алерт на пробой».')}</p>
        )}
        <ul className="divide-y divide-white/[0.06]">
          {active.map(({ alert, distance }) => (
            <AlertRow key={alert.id} alert={alert} distance={distance} onRemove={() => remove(alert.id)} />
          ))}
        </ul>
      </section>

      {fired.length > 0 && (
        <section>
          <h3 className="mb-1 text-[12px] text-white/40">{tr('Сработали')}</h3>
          <ul className="divide-y divide-white/[0.06]">
            {fired.map((a) => (
              <li key={a.id} className="flex items-baseline justify-between gap-3 py-2 text-white/40">
                <span className="tabular-nums">{a.symbol} {formatPrice(a.targetPrice)}{a.triggeredAt ? `, ${when(a.triggeredAt)}` : ''}</span>
                <button type="button" onClick={() => remove(a.id)} className="text-[11px] hover:text-white/70">{tr('Убрать')}</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
