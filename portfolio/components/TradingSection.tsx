import { LOCALE, tr } from '../../utils/i18n'
import React, { useState } from 'react'
import { formatMoney } from '../domain/money'
import { useTrading } from '../trading/tradingStore'
import { accountStats, amountProblem, type AccountStats, type Market, type Movement, type TradingAccount } from '../trading/tradingStats'
import { obedience } from '../trading/positions'

const MARKET_LABEL: Record<Market, string> = { forex: tr('Форекс'), crypto: tr('Крипта') }
const RECENT_MOVES = 8
const SPARK_W = 240
const SPARK_H = 48

const parseAmount = (raw: string) => Number(raw.replace(',', '.').replace(/\s/g, ''))
const signed = (n: number) => `${n >= 0 ? '+' : '−'}${formatMoney(Math.abs(n), 'USD', 2)}`
const pct = (n: number | null) => (n === null ? '—' : `${(n * 100).toFixed(0)}%`)

function Sparkline({ curve }: { curve: AccountStats['curve'] }) {
  if (curve.length < 2) return null
  const values = curve.map((p) => p.balance)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const points = values.map((v, i) => `${(i / (values.length - 1)) * SPARK_W},${SPARK_H - ((v - min) / span) * SPARK_H}`).join(' ')
  const isUp = values[values.length - 1] >= values[0]
  return (
    <svg viewBox={`0 0 ${SPARK_W} ${SPARK_H}`} className="h-12 w-full max-w-[240px]" aria-hidden="true" preserveAspectRatio="none">
      <polyline points={points} fill="none" strokeWidth="2" vectorEffect="non-scaling-stroke"
        stroke={isUp ? 'var(--tb-money)' : 'var(--accent-red)'} />
    </svg>
  )
}

type Form = { kind: 'trade' } | { kind: 'deposit' } | { kind: 'withdraw' } | null

function AccountBlock({ account, movements }: { account: TradingAccount; movements: readonly Movement[] }) {
  const { addTrade, addTransfer, removeMovement, removeAccount, positions, closePosition } = useTrading()
  const stats = accountStats(account, movements)
  const open = positions.filter((p) => p.accountId === account.id)
  const followed = obedience(movements.flatMap((m) => (m.accountId === account.id && m.kind === 'trade' ? [m] : [])))
  const [closingId, setClosingId] = useState<string | null>(null)
  const [exitPrice, setExitPrice] = useState('')
  const [form, setForm] = useState<Form>(null)
  const [amount, setAmount] = useState('')
  const [symbol, setSymbol] = useState(account.market === 'forex' ? 'EURUSD' : 'BTCUSDT')
  const [side, setSide] = useState<'long' | 'short'>('long')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false)

  const close = () => { setForm(null); setAmount(''); setNote(''); setError(null) }
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form) return
    const problem = amountProblem(amount, form.kind)
    if (problem) { setError(problem); return }
    if (form.kind === 'trade') addTrade(account.id, { symbol, side, pnl: parseAmount(amount), note })
    else addTransfer(account.id, form.kind, parseAmount(amount))
    close()
  }

  const recent = movements.filter((m) => m.accountId === account.id).sort((a, b) => b.at - a.at).slice(0, RECENT_MOVES)

  return (
    <div className="py-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-[var(--text-secondary)]">{account.name} · {MARKET_LABEL[account.market]}</p>
          <p data-money className="mt-1 text-[32px] font-semibold tabular-nums text-white">{formatMoney(stats.balance, 'USD', 2)}</p>
          <p data-money className={`text-sm tabular-nums ${stats.pnl >= 0 ? 'text-[var(--tb-money)]' : 'text-[var(--accent-red)]'}`}>
            {signed(stats.pnl)}{tr(' торговлей')}{stats.pnlPct !== null ? `, ${stats.pnl >= 0 ? '+' : '−'}${Math.abs(stats.pnlPct * 100).toFixed(1)}%` : ''}
          </p>
        </div>
        <Sparkline curve={stats.curve} />
      </div>

      <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-[13px] tabular-nums">
        <div><dt className="inline text-[var(--text-secondary)]">{tr('Сделок ')}</dt><dd className="inline text-white">{stats.trades}</dd></div>
        <div><dt className="inline text-[var(--text-secondary)]">{tr('Винрейт ')}</dt><dd className="inline text-white">{pct(stats.winRate)}</dd></div>
        <div><dt className="inline text-[var(--text-secondary)]">Profit factor </dt><dd className="inline text-white">{stats.profitFactor === null ? '—' : stats.profitFactor.toFixed(2)}</dd></div>
        <div><dt className="inline text-[var(--text-secondary)]">{tr('Макс. просадка ')}</dt><dd className="inline text-white">{pct(stats.maxDrawdown)}</dd></div>
        <div data-money><dt className="inline text-[var(--text-secondary)]">{tr('Средняя прибыль / убыток ')}</dt>
          <dd className="inline text-white">{stats.avgWin === null ? '—' : formatMoney(stats.avgWin, 'USD')} / {stats.avgLoss === null ? '—' : formatMoney(Math.abs(stats.avgLoss), 'USD')}</dd></div>
      </dl>

      {(followed.withLilith.trades > 0 || followed.againstLilith.trades > 0) && (
        <p data-money className="mt-2 text-[13px] tabular-nums text-[var(--text-secondary)]">
          {tr('С Лилит: ')}{followed.withLilith.trades}{tr(' сделок, ')}<span className={followed.withLilith.pnl >= 0 ? 'text-[var(--tb-money)]' : 'text-[var(--accent-red)]'}>{signed(followed.withLilith.pnl)}</span>
          {' · '}{tr('Против неё: ')}{followed.againstLilith.trades}, <span className={followed.againstLilith.pnl >= 0 ? 'text-[var(--tb-money)]' : 'text-[var(--accent-red)]'}>{signed(followed.againstLilith.pnl)}</span>
        </p>
      )}

      {open.length > 0 && (
        <ul className="mt-4 space-y-2 text-[13px]" aria-label={tr('Открытые сделки')}>
          {open.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-white/[0.04] px-3 py-2">
              <span className="text-white">{p.symbol} {p.side === 'long' ? tr('лонг') : tr('шорт')}</span>
              <span className="tabular-nums text-[var(--text-secondary)]">{tr('вход ')}{p.entry}{tr(' · стоп ')}{p.stop}{p.take ? tr(' · тейк {0}', p.take) : tr(' · без тейка')}</span>
              {p.gate === 'no_go' && <span className="text-[var(--accent-red)]">{tr('против Лилит')}</span>}
              {closingId === p.id ? (
                <form className="ml-auto flex items-center gap-2" onSubmit={(e) => {
                  e.preventDefault()
                  const price = parseAmount(exitPrice)
                  if (!(price > 0)) return
                  closePosition(p.id, price, 'manual')
                  setClosingId(null); setExitPrice('')
                }}>
                  <input autoFocus inputMode="decimal" value={exitPrice} onChange={(e) => setExitPrice(e.target.value)} placeholder={tr('цена выхода')}
                    className="w-28 rounded-lg bg-white/[0.06] px-2 py-1 text-white outline-none" />
                  <button type="submit" className="text-white">{tr('Закрыть')}</button>
                  <button type="button" onClick={() => setClosingId(null)} className="text-[var(--text-secondary)] hover:text-white">{tr('Отмена')}</button>
                </form>
              ) : (
                <button type="button" onClick={() => setClosingId(p.id)} className="ml-auto text-[var(--text-secondary)] hover:text-white">{tr('Закрыть вручную')}</button>
              )}
            </li>
          ))}
          <li className="px-1 text-[11px] text-[var(--text-secondary)]">{tr('Закроются сами по стопу или тейку, пока сайт открыт; если сайт был закрыт, проверю по свечам, когда откроешь.')}</li>
        </ul>
      )}

      <div className="mt-4 flex flex-wrap gap-2 text-[13px]">
        <button type="button" onClick={() => setForm({ kind: 'trade' })} className="rounded-lg bg-[var(--tb-accent)] px-3 py-1.5 font-medium text-black">{tr('+ Сделка')}</button>
        <button type="button" onClick={() => setForm({ kind: 'deposit' })} className="rounded-lg bg-white/[0.06] px-3 py-1.5 text-white/80 hover:text-white">{tr('Пополнить')}</button>
        <button type="button" onClick={() => setForm({ kind: 'withdraw' })} className="rounded-lg bg-white/[0.06] px-3 py-1.5 text-white/80 hover:text-white">{tr('Вывести')}</button>
        {isConfirmingDelete ? (
          <span className="ml-auto flex items-center gap-3 text-[var(--text-secondary)]">
            {tr('Удалить счёт со всеми сделками?')}
            <button type="button" onClick={() => removeAccount(account.id)} className="text-[var(--accent-red)]">{tr('Удалить')}</button>
            <button type="button" onClick={() => setIsConfirmingDelete(false)} className="hover:text-white">{tr('Нет')}</button>
          </span>
        ) : (
          <button type="button" onClick={() => setIsConfirmingDelete(true)} className="ml-auto px-2 text-[var(--text-secondary)] hover:text-white">{tr('Удалить счёт')}</button>
        )}
      </div>

      {form && (
        <form onSubmit={submit} className="mt-4 flex flex-wrap items-end gap-3 text-[13px]">
          {form.kind === 'trade' && (
            <>
              <label className="flex flex-col gap-1 text-[var(--text-secondary)]">{tr('Инструмент')}
                <input value={symbol} onChange={(e) => setSymbol(e.target.value)} className="w-28 rounded-lg bg-white/[0.06] px-3 py-2 text-white outline-none" />
              </label>
              <div role="radiogroup" aria-label={tr('Направление')} className="flex rounded-lg bg-white/[0.06] p-0.5">
                {(['long', 'short'] as const).map((s) => (
                  <button key={s} type="button" role="radio" aria-checked={side === s} onClick={() => setSide(s)}
                    className={`rounded-md px-3 py-1.5 ${side === s ? 'bg-white/[0.12] text-white' : 'text-white/50'}`}>{s === 'long' ? tr('Лонг') : tr('Шорт')}</button>
                ))}
              </div>
            </>
          )}
          <label className="flex flex-col gap-1 text-[var(--text-secondary)]">
            {form.kind === 'trade' ? tr('Результат, $ (минус для убытка)') : tr('Сумма, $')}
            <input autoFocus inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); setError(null) }}
              placeholder={form.kind === 'trade' ? tr('+120 или -45') : '500'} className="w-40 rounded-lg bg-white/[0.06] px-3 py-2 text-white outline-none" />
          </label>
          {form.kind === 'trade' && (
            <label className="flex min-w-[160px] flex-1 flex-col gap-1 text-[var(--text-secondary)]">{tr('Заметка')}
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={tr('по плану, стоп за минимумом')} className="rounded-lg bg-white/[0.06] px-3 py-2 text-white outline-none" />
            </label>
          )}
          <button type="submit" className="rounded-lg bg-white px-4 py-2 font-medium text-black">{tr('Записать')}</button>
          <button type="button" onClick={close} className="px-2 py-2 text-[var(--text-secondary)] hover:text-white">{tr('Отмена')}</button>
          {error && <p role="alert" className="w-full text-[var(--accent-red)]">{error}</p>}
        </form>
      )}

      {recent.length > 0 && (
        <ul className="mt-5 divide-y divide-white/[0.06] text-[13px]">
          {recent.map((m) => (
            <li key={m.id} className="group flex items-center gap-3 py-2">
              <span className="w-24 text-[var(--text-secondary)] tabular-nums">{new Date(m.at).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' })}</span>
              <span className="flex-1 text-white/80">
                {m.kind === 'trade' ? `${m.symbol} ${m.side === 'long' ? tr('лонг') : tr('шорт')}${m.note ? ` · ${m.note}` : ''}` : m.kind === 'deposit' ? tr('Пополнение') : tr('Вывод')}
              </span>
              <span data-money className={`tabular-nums ${m.kind === 'trade' ? (m.pnl >= 0 ? 'text-[var(--tb-money)]' : 'text-[var(--accent-red)]') : 'text-white/70'}`}>
                {m.kind === 'trade' ? signed(m.pnl) : m.kind === 'deposit' ? `+${formatMoney(m.amount, 'USD', 2)}` : `−${formatMoney(m.amount, 'USD', 2)}`}
              </span>
              <button type="button" onClick={() => removeMovement(m.id)} aria-label={tr('Удалить запись')}
                className="text-[var(--text-secondary)] opacity-0 hover:text-white group-hover:opacity-100 focus:opacity-100">×</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Trading capital: forex and crypto accounts with their trades, separate from the net worth above. */
export function TradingSection() {
  const { accounts, movements, addAccount } = useTrading()
  const [isAdding, setIsAdding] = useState(false)
  const [name, setName] = useState('')
  const [market, setMarket] = useState<Market>('forex')
  const [start, setStart] = useState('')
  const [error, setError] = useState<string | null>(null)

  const total = accounts.reduce((sum, a) => sum + accountStats(a, movements).balance, 0)
  const create = (e: React.FormEvent) => {
    e.preventDefault()
    const problem = amountProblem(start || '0', 'start')
    if (problem) { setError(problem); return }
    addAccount(name, market, parseAmount(start || '0'))
    setIsAdding(false); setName(''); setStart(''); setError(null)
  }

  return (
    <section className="mt-14" aria-label={tr('Трейдинг')}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-[var(--text-secondary)]">{tr('Трейдинг')}</p>
          {accounts.length > 0 && <p data-money className="mt-1 text-[22px] font-semibold tabular-nums text-white">{formatMoney(total, 'USD', 2)}</p>}
        </div>
        {!isAdding && (
          <button type="button" onClick={() => setIsAdding(true)} className="text-[13px] text-[var(--tb-accent)] hover:brightness-125">{tr('Новый торговый счёт')}</button>
        )}
      </div>

      {accounts.length === 0 && !isAdding && (
        <p className="mt-3 max-w-lg text-sm leading-relaxed text-[var(--text-secondary)]">
          {tr('Отдельный капитал под торговлю: форекс или крипта. Записывай каждую сделку с результатом, и тут будет видно баланс, винрейт, просадку и кривую счёта. Лилит тоже это увидит.')}
        </p>
      )}

      {isAdding && (
        <form onSubmit={create} className="mt-4 flex flex-wrap items-end gap-3 text-[13px]">
          <label className="flex flex-col gap-1 text-[var(--text-secondary)]">{tr('Название')}
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={tr('Мой форекс')} className="w-44 rounded-lg bg-white/[0.06] px-3 py-2 text-white outline-none" />
          </label>
          <div role="radiogroup" aria-label={tr('Рынок')} className="flex rounded-lg bg-white/[0.06] p-0.5">
            {(['forex', 'crypto'] as const).map((m) => (
              <button key={m} type="button" role="radio" aria-checked={market === m} onClick={() => setMarket(m)}
                className={`rounded-md px-3 py-1.5 ${market === m ? 'bg-white/[0.12] text-white' : 'text-white/50'}`}>{MARKET_LABEL[m]}</button>
            ))}
          </div>
          <label className="flex flex-col gap-1 text-[var(--text-secondary)]">{tr('Стартовый баланс, $')}
            <input inputMode="decimal" value={start} onChange={(e) => { setStart(e.target.value); setError(null) }} placeholder="1000" className="w-32 rounded-lg bg-white/[0.06] px-3 py-2 text-white outline-none" />
          </label>
          <button type="submit" className="rounded-lg bg-white px-4 py-2 font-medium text-black">{tr('Создать')}</button>
          <button type="button" onClick={() => setIsAdding(false)} className="px-2 py-2 text-[var(--text-secondary)] hover:text-white">{tr('Отмена')}</button>
          {error && <p role="alert" className="w-full text-[var(--accent-red)]">{error}</p>}
        </form>
      )}

      {accounts.length > 0 && (
        <div className="mt-2 divide-y divide-white/[0.06]">
          {accounts.map((a) => <AccountBlock key={a.id} account={a} movements={movements} />)}
        </div>
      )}
    </section>
  )
}
