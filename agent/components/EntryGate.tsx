import { useState } from 'react'
import { GATE_LINES, gateVerdict, type GateAnswers } from '../entryGate'
import { formatPrice } from '../format'
import { useJournal } from '../journal'
import { read, write } from '../deviceKey'

type Props = { symbol: string; timeframe: string; price: number; onAsk: (prompt: string) => void; onClose: () => void }

const DEPOSIT_STORAGE = 'tb.gate.deposit'

const toNumber = (text: string) => Number(text.replace(',', '.').replace(/\s/g, ''))

function gatePrompt(symbol: string, a: GateAnswers): string {
  return [
    `Хочу войти в ${a.side === 'long' ? 'лонг' : 'шорт'} по ${symbol}: вход ${a.entry}, стоп ${a.stop || 'нет'}, тейк ${a.take || 'нет'},`,
    `депозит ${a.deposit}$, позиция ${a.positionUsd}$. План записан: ${a.hasWrittenPlan ? 'да' : 'нет'}.`,
    `Недавно был убыток: ${a.isAfterRecentLoss ? 'да' : 'нет'}. По тренду старшего таймфрейма: ${a.isWithTrend ? 'да' : 'нет'}.`,
    'Проверь меня перед входом: что не так, как исправить и пускаешь ли ты меня. Нарисуй вход, стоп и тейк, если сделка нормальная.',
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
  const [side, setSide] = useState<'long' | 'short'>('long')
  const [entry, setEntry] = useState(price > 0 ? String(price) : '')
  const [stop, setStop] = useState('')
  const [take, setTake] = useState('')
  const [deposit, setDeposit] = useState(() => read(DEPOSIT_STORAGE) ?? '')
  const [positionUsd, setPositionUsd] = useState('')
  const [hasWrittenPlan, setHasWrittenPlan] = useState(false)
  const [isAfterRecentLoss, setIsAfterRecentLoss] = useState(false)
  const [isWithTrend, setIsWithTrend] = useState(true)

  const answers: GateAnswers = {
    side, entry: toNumber(entry), stop: toNumber(stop) || 0, take: toNumber(take) || 0,
    deposit: toNumber(deposit), positionUsd: toNumber(positionUsd), hasWrittenPlan, isAfterRecentLoss, isWithTrend,
  }
  const verdict = gateVerdict(answers)
  const isFilled = Boolean(entry && deposit && positionUsd)

  const handleDeposit = (value: string) => {
    setDeposit(value)
    write(DEPOSIT_STORAGE, value || null)
  }

  const recordEntry = () => {
    const rr = verdict.rewardRisk ? `, R:R 1:${verdict.rewardRisk.toFixed(1)}` : ''
    addNote({
      text: `Вход ${side === 'long' ? 'лонг' : 'шорт'} ${formatPrice(answers.entry)}, стоп ${formatPrice(answers.stop)}${answers.take ? `, тейк ${formatPrice(answers.take)}` : ''}, риск ${verdict.riskUsd.toFixed(2)}$ (${verdict.riskPct.toFixed(1)}%)${rr}. Прошёл проверку Лилит.`,
      symbol, timeframe, price: answers.entry, source: 'user',
    })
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
          {[...verdict.blocks, ...verdict.warnings].map((key) => (
            <p key={key} className={`text-[12px] leading-snug ${(verdict.blocks as string[]).includes(key) ? 'text-white/90' : 'text-white/55'}`}>
              <span className="text-white/35">Лилит: </span>{GATE_LINES[key]}
            </p>
          ))}
          {verdict.verdict === 'go' ? (
            <button type="button" onClick={recordEntry} className="w-full rounded-md bg-white py-2 text-[12px] font-medium text-black">
              Пускаю. Записать вход в журнал
            </button>
          ) : (
            <p className="text-[12px] font-medium text-white/90">Не пущу.</p>
          )}
          <button type="button" onClick={() => onAsk(gatePrompt(symbol, answers))}
            className="w-full rounded-md border border-white/[0.08] py-2 text-[12px] text-white/65 hover:border-white/25 hover:text-white">
            Пусть Лилит разберёт подробно
          </button>
        </div>
      )}
    </section>
  )
}
