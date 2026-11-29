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
    n.event && n.minutesToEvent !== null ? `Через ${n.minutesToEvent} мин сильная новость: ${n.event.currency} ${n.event.title}.` : '',
    n.moodLine ? `${n.moodLine}${n.isAgainstMood ? ' Это против моей стороны.' : ''}` : '',
  ].filter(Boolean)
}

function gatePrompt(symbol: string, a: GateAnswers, news: EntryNews): string {
  return [
    `Хочу войти в ${a.side === 'long' ? 'лонг' : 'шорт'} по ${symbol}: вход ${a.entry}, стоп ${a.stop || 'нет'}, тейк ${a.take || 'нет'},`,
    `депозит ${a.deposit}$, позиция ${a.positionUsd}$. План записан: ${a.hasWrittenPlan ? 'да' : 'нет'}.`,
    `Недавно был убыток: ${a.isAfterRecentLoss ? 'да' : 'нет'}. По тренду старшего таймфрейма: ${a.isWithTrend ? 'да' : 'нет'}.`,
    ...newsFacts(news),
    'Проверь меня перед входом: что не так, как исправить и пускаешь ли ты меня. Учти новости. Нарисуй вход, стоп и тейк, если сделка нормальная.',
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
    const outcome = isGo ? 'Прошёл проверку Лилит.' : 'Вошёл против вердикта Лилит.'
    addNote({
      text: `Вход ${side === 'long' ? 'лонг' : 'шорт'} ${formatPrice(answers.entry)}, стоп ${formatPrice(answers.stop)}${answers.take ? `, тейк ${formatPrice(answers.take)}` : ''}, риск ${verdict.riskUsd.toFixed(2)}$ (${verdict.riskPct.toFixed(1)}%)${rr}. ${outcome}`,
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
    <section aria-label="Проверка перед входом" className="space-y-3 rounded-lg border border-white/[0.08] p-3">
      <div className="flex items-center justify-between">
        <h3 className="text-[12px] font-medium text-white/80">Хочу войти в {symbol}</h3>
        <button type="button" onClick={onClose} className="text-[11px] text-white/35 hover:text-white/75">Закрыть</button>
      </div>
      <div className="flex gap-2 text-[12px]">
        {(['long', 'short'] as const).map((s) => (
          <button key={s} type="button" onClick={() => setSide(s)} aria-pressed={side === s}
            className={`flex-1 rounded-md py-1.5 ${side === s ? 'bg-white text-black' : 'border border-white/[0.08] text-white/55'}`}>
            {s === 'long' ? 'Лонг' : 'Шорт'}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Field label="Вход" value={entry} onChange={setEntry} />
        <Field label="Стоп" value={stop} onChange={setStop} />
        <Field label="Тейк" value={take} onChange={setTake} />
        <Field label="Депозит, $" value={deposit} onChange={handleDeposit} />
        <Field label="Позиция, $" value={positionUsd} onChange={setPositionUsd} />
      </div>
      <div className="space-y-1.5">
        <Check label="План записан до входа" checked={hasWrittenPlan} onChange={setHasWrittenPlan} />
        <Check label="Последний час был убыток" checked={isAfterRecentLoss} onChange={setIsAfterRecentLoss} />
        <Check label="Вход по тренду старшего таймфрейма" checked={isWithTrend} onChange={setIsWithTrend} />
      </div>

      {isFilled && (
        <div className="space-y-2 border-t border-white/[0.06] pt-3">
          <p className="text-[12px] tabular-nums text-white/50">
            Риск {verdict.riskUsd.toFixed(2)}$ ({verdict.riskPct.toFixed(1)}%){verdict.rewardRisk ? `, R:R 1:${verdict.rewardRisk.toFixed(1)}` : ''}
          </p>
          {newsFacts(entryNews).map((line) => (
            <p key={line} className="text-[12px] leading-snug text-white/55">{line}</p>
          ))}
          {[...verdict.blocks, ...verdict.warnings].map((key) => (
            <p key={key} className={`text-[12px] leading-snug ${(verdict.blocks as string[]).includes(key) ? 'text-white/90' : 'text-white/55'}`}>
              <span className="text-white/35">Лилит: </span>{GATE_LINES[key]}
            </p>
          ))}
          {!isGo && <p className="text-[12px] font-medium text-white/90">Не пущу.</p>}
          {accounts.length > 1 && (
            <label className="flex items-center justify-between gap-2 text-[12px] text-white/50">
              Счёт
              <select value={account?.id ?? ''} onChange={(e) => setAccountId(e.target.value)} data-sfx="none"
                className="rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-1 text-white/85">
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
          )}
          {isGo && canOpen && (
            <button type="button" onClick={() => recordEntry(true)} className="w-full rounded-md bg-white py-2 text-[12px] font-medium text-black">
              Пускаю. Открыть сделку в счёте {account?.name}
            </button>
          )}
          {isGo && (
            <button type="button" onClick={() => recordEntry(false)}
              className={`w-full rounded-md py-2 text-[12px] ${canOpen ? 'border border-white/[0.08] text-white/65 hover:text-white' : 'bg-white font-medium text-black'}`}>
              {canOpen ? 'Только записать в журнал' : 'Пускаю. Записать вход в журнал'}
            </button>
          )}
          {!isGo && canOpen && (
            <button type="button" onClick={() => recordEntry(true)}
              className="w-full rounded-md border border-[var(--accent-red)]/40 py-2 text-[12px] text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10">
              Всё равно войти. Запишу, что ты против Лилит
            </button>
          )}
          {!accounts.length && (
            <p className="text-[11px] leading-snug text-white/40">Создай торговый счёт в «Мой капитал», и вход откроется там сделкой, которая сама закроется по стопу или тейку.</p>
          )}
          <button type="button" onClick={() => onAsk(gatePrompt(symbol, answers, entryNews))}
            className="w-full rounded-md border border-white/[0.08] py-2 text-[12px] text-white/65 hover:border-white/25 hover:text-white">
            Пусть Лилит разберёт подробно
          </button>
        </div>
      )}
    </section>
  )
}
