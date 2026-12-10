import { tr } from '../../utils/i18n'
import { useEffect, useState } from 'react'
import { GATE_LINES, gateVerdict, type GateAnswers } from '../entryGate'
import { formatPrice } from '../format'
import { useJournal } from '../journal'
import { read, write } from '../deviceKey'
import { useTrading } from '../../portfolio/trading/tradingStore'
import { loadNews, newsForEntry, type EntryNews, type News } from '../../services/news'

type Props = { symbol: string; timeframe: string; price: number; onAsk: (prompt: string) => void; onClose: () => void }

const DEPOSIT_STORAGE = 'tb.gate.deposit'

const toNumber = (text: string) => Number(text.replace(',', '.').replace(/\s/g, ''))

function newsFacts(n: EntryNews): string[] {
  return [
    n.event && n.minutesToEvent !== null ? tr('Через {0} мин сильная новость: {1} {2}.', n.minutesToEvent, n.event.currency, n.event.title) : '',
    n.moodLine ? `${n.moodLine}${n.isAgainstMood ? tr(' Это против моей стороны.') : ''}` : '',
  ].filter(Boolean)
}

function gatePrompt(symbol: string, a: GateAnswers, news: EntryNews): string {
  return [
    tr('Хочу войти в {0} по {1}: вход {2}, стоп {3}, тейк {4},', a.side === 'long' ? tr('лонг') : tr('шорт'), symbol, a.entry, a.stop || tr('нет'), a.take || tr('нет')),
    tr('депозит {0}$, позиция {1}$. План записан: {2}.', a.deposit, a.positionUsd, a.hasWrittenPlan ? tr('да') : tr('нет')),
    tr('Недавно был убыток: {0}. По тренду старшего таймфрейма: {1}.', a.isAfterRecentLoss ? tr('да') : tr('нет'), a.isWithTrend ? tr('да') : tr('нет')),
    ...newsFacts(news),
    tr('Проверь меня перед входом: что не так, как исправить и пускаешь ли ты меня. Учти новости. Нарисуй вход, стоп и тейк, если сделка нормальная.'),
  ].join('\n')
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex flex-col gap-1 text-[11px] text-white/40">
      {label}
      <input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)}
        className="rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-1.5 text-[13px] tabular-nums text-white/85 focus:border-white/25 focus:outline-none" />
    </label>
  )
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-[12px] text-white/70">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="accent-white" />
      {label}
    </label>
  )
}

/** "Лилит не даёт войти": the checklist that stands between an idea and the buy button. */
export function EntryGate({ symbol, timeframe, price, onAsk, onClose }: Props) {
  const addNote = useJournal((s) => s.add)
  const accounts = useTrading((s) => s.accounts)
  const openPosition = useTrading((s) => s.openPosition)
  const [accountId, setAccountId] = useState(() => accounts[0]?.id ?? '')
  const [side, setSide] = useState<'long' | 'short'>('long')
  const [entry, setEntry] = useState(price > 0 ? String(price) : '')
  const [stop, setStop] = useState('')
  const [take, setTake] = useState('')
  const [deposit, setDeposit] = useState(() => read(DEPOSIT_STORAGE) ?? '')
  const [positionUsd, setPositionUsd] = useState('')
  const [hasWrittenPlan, setHasWrittenPlan] = useState(false)
  const [isAfterRecentLoss, setIsAfterRecentLoss] = useState(false)
  const [isWithTrend, setIsWithTrend] = useState(true)
  const [news, setNews] = useState<News | null>(null)

  useEffect(() => {
    let isActive = true
    // Without news the gate still works on the chart rules alone.
    loadNews().then((n) => { if (isActive) setNews(n) }).catch((error: unknown) => console.warn('Gate news unavailable', error))
    return () => { isActive = false }
  }, [])
  const entryNews = newsForEntry(news, symbol, side, Date.now())

  const answers: GateAnswers = {
    side, entry: toNumber(entry), stop: toNumber(stop) || 0, take: toNumber(take) || 0,
    deposit: toNumber(deposit), positionUsd: toNumber(positionUsd), hasWrittenPlan, isAfterRecentLoss, isWithTrend,
    minutesToNews: entryNews.minutesToEvent, isAgainstNews: entryNews.isAgainstMood,
  }
  const verdict = gateVerdict(answers)
  const isFilled = Boolean(entry && deposit && positionUsd)

  const handleDeposit = (value: string) => {
    setDeposit(value)
    write(DEPOSIT_STORAGE, value || null)
  }

  const isGo = verdict.verdict === 'go'
  /** The account the trade goes to, if the student has one; a stop is required to open a position. */
  const account = accounts.find((a) => a.id === accountId) ?? accounts[0]
  const canOpen = Boolean(account) && answers.stop > 0 && answers.entry > 0 && answers.positionUsd > 0 && !verdict.blocks.includes('bad_stop') && !verdict.blocks.includes('bad_numbers')

  const recordEntry = (withPosition: boolean) => {
    const rr = verdict.rewardRisk ? `, R:R 1:${verdict.rewardRisk.toFixed(1)}` : ''
    const outcome = isGo ? tr('Прошёл проверку Лилит.') : tr('Вошёл против вердикта Лилит.')
    addNote({
      text: tr('Вход {0} {1}, стоп {2}{3}, риск {4}$ ({5}%){6}. {7}', side === 'long' ? tr('лонг') : tr('шорт'), formatPrice(answers.entry), formatPrice(answers.stop), answers.take ? tr(', тейк {0}', formatPrice(answers.take)) : '', verdict.riskUsd.toFixed(2), verdict.riskPct.toFixed(1), rr, outcome),
      symbol, timeframe, price: answers.entry, source: 'user',
    })
    if (withPosition && account) {
      openPosition({
        accountId: account.id, symbol, side, entry: answers.entry, stop: answers.stop, take: answers.take,
        units: answers.positionUsd / answers.entry, gate: isGo ? 'go' : 'no_go',
      })
    }
    onClose()
  }

  return (
    <section aria-label={tr('Проверка перед входом')} className="space-y-3 rounded-lg border border-white/[0.08] p-3">
      <div className="flex items-center justify-between">
        <h3 className="text-[12px] font-medium text-white/80">{tr('Хочу войти в ')}{symbol}</h3>
        <button type="button" onClick={onClose} className="text-[11px] text-white/35 hover:text-white/75">{tr('Закрыть')}</button>
      </div>
      <div className="flex gap-2 text-[12px]">
        {(['long', 'short'] as const).map((s) => (
          <button key={s} type="button" onClick={() => setSide(s)} aria-pressed={side === s}
            className={`flex-1 rounded-md py-1.5 ${side === s ? 'bg-white text-black' : 'border border-white/[0.08] text-white/55'}`}>
            {s === 'long' ? tr('Лонг') : tr('Шорт')}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Field label={tr('Вход')} value={entry} onChange={setEntry} />
        <Field label={tr('Стоп')} value={stop} onChange={setStop} />
        <Field label={tr('Тейк')} value={take} onChange={setTake} />
        <Field label={tr('Депозит, $')} value={deposit} onChange={handleDeposit} />
        <Field label={tr('Позиция, $')} value={positionUsd} onChange={setPositionUsd} />
      </div>
      <div className="space-y-1.5">
        <Check label={tr('План записан до входа')} checked={hasWrittenPlan} onChange={setHasWrittenPlan} />
        <Check label={tr('Последний час был убыток')} checked={isAfterRecentLoss} onChange={setIsAfterRecentLoss} />
        <Check label={tr('Вход по тренду старшего таймфрейма')} checked={isWithTrend} onChange={setIsWithTrend} />
      </div>

      {isFilled && (
        <div className="space-y-2 border-t border-white/[0.06] pt-3">
          <p className="text-[12px] tabular-nums text-white/50">
            {tr('Риск ')}{verdict.riskUsd.toFixed(2)}$ ({verdict.riskPct.toFixed(1)}%){verdict.rewardRisk ? `, R:R 1:${verdict.rewardRisk.toFixed(1)}` : ''}
          </p>
          {newsFacts(entryNews).map((line) => (
            <p key={line} className="text-[12px] leading-snug text-white/55">{line}</p>
          ))}
          {[...verdict.blocks, ...verdict.warnings].map((key) => (
            <p key={key} className={`text-[12px] leading-snug ${(verdict.blocks as string[]).includes(key) ? 'text-white/90' : 'text-white/55'}`}>
              <span className="text-white/35">{tr('Лилит: ')}</span>{GATE_LINES[key]}
            </p>
          ))}
          {!isGo && <p className="text-[12px] font-medium text-white/90">{tr('Не пущу.')}</p>}
          {accounts.length > 1 && (
            <label className="flex items-center justify-between gap-2 text-[12px] text-white/50">
              {tr('Счёт')}
              <select value={account?.id ?? ''} onChange={(e) => setAccountId(e.target.value)} data-sfx="none"
                className="rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-1 text-white/85">
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
          )}
          {isGo && canOpen && (
            <button type="button" onClick={() => recordEntry(true)} className="w-full rounded-md bg-white py-2 text-[12px] font-medium text-black">
              {tr('Пускаю. Открыть сделку в счёте ')}{account?.name}
            </button>
          )}
          {isGo && (
            <button type="button" onClick={() => recordEntry(false)}
              className={`w-full rounded-md py-2 text-[12px] ${canOpen ? 'border border-white/[0.08] text-white/65 hover:text-white' : 'bg-white font-medium text-black'}`}>
              {canOpen ? tr('Только записать в журнал') : tr('Пускаю. Записать вход в журнал')}
            </button>
          )}
          {!isGo && canOpen && (
            <button type="button" onClick={() => recordEntry(true)}
              className="w-full rounded-md border border-[var(--accent-red)]/40 py-2 text-[12px] text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10">
              {tr('Всё равно войти. Запишу, что ты против Лилит')}
            </button>
          )}
          {!accounts.length && (
            <p className="text-[11px] leading-snug text-white/40">{tr('Создай торговый счёт в «Мой капитал», и вход откроется там сделкой, которая сама закроется по стопу или тейку.')}</p>
          )}
          <button type="button" onClick={() => onAsk(gatePrompt(symbol, answers, entryNews))}
            className="w-full rounded-md border border-white/[0.08] py-2 text-[12px] text-white/65 hover:border-white/25 hover:text-white">
            {tr('Пусть Лилит разберёт подробно')}
          </button>
        </div>
      )}
    </section>
  )
}
