import { LOCALE, tr } from '../../utils/i18n'
import { useMemo, useState } from 'react'
import { useJournal } from '../journal'
import { formatPrice } from '../format'
import { RichText } from './RichText'
import { tradeReviewPrompt } from '../tradeReview'
import { EntryGate } from './EntryGate'

type Props = { symbol: string; timeframe: string; price: number; onAsk: (prompt: string) => void }

const REVIEW_PROMPT =
  tr('Разбери мой журнал сделок: какие ошибки повторяются, где я нарушаю свой план, что поменять. Коротко по пунктам.')
/** Below this many notes a review has nothing to find. */
const MIN_NOTES_FOR_REVIEW = 3

function when(ts: number): string {
  return new Date(ts).toLocaleString(LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

/** Trade journal: plans, reasons and mistakes, written by the user or the AI. Lives in this browser. */
export function JournalView({ symbol, timeframe, price, onAsk }: Props) {
  const notes = useJournal((s) => s.notes)
  const addNote = useJournal((s) => s.add)
  const removeNote = useJournal((s) => s.remove)
  const [draft, setDraft] = useState('')
  const [isAllSymbols, setIsAllSymbols] = useState(false)
  const [isGateOpen, setIsGateOpen] = useState(false)

  const shownNotes = useMemo(
    () => (isAllSymbols ? notes : notes.filter((n) => n.symbol === symbol)),
    [notes, symbol, isAllSymbols],
  )

  const save = () => {
    const text = draft.trim()
    if (!text) return
    addNote({ text, symbol, timeframe, price, source: 'user' })
    setDraft('')
  }

  return (
    <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5 scrollbar-thin text-[13px]">
      {isGateOpen ? (
        <EntryGate symbol={symbol} timeframe={timeframe} price={price} onAsk={onAsk} onClose={() => setIsGateOpen(false)} />
      ) : (
        <button type="button" onClick={() => setIsGateOpen(true)}
          className="w-full rounded-lg bg-white py-2 text-[12px] font-medium text-black">
          {tr('Хочу войти: пусть Лилит проверит')}
        </button>
      )}
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); save() }}>
        <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={2} aria-label={tr('Новая запись')}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save() } }}
          placeholder={tr('План, причина входа, ошибка по {0}', symbol)}
          className="w-full resize-none rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-white/85 placeholder:text-white/25 focus:border-white/25 focus:outline-none" />
        <div className="flex items-center justify-between">
          <button type="button" onClick={() => setIsAllSymbols((v) => !v)} className="text-[12px] text-white/40 hover:text-white/75">
            {isAllSymbols ? tr('Показаны все символы') : tr('Показан только {0}', symbol)}
          </button>
          <button type="submit" data-sfx="note" disabled={!draft.trim()} className="rounded-lg bg-white px-3 py-1.5 text-[12px] font-medium text-black disabled:opacity-20">
            {tr('Записать')}
          </button>
        </div>
      </form>

      {notes.length >= MIN_NOTES_FOR_REVIEW && (
        <button type="button" onClick={() => onAsk(REVIEW_PROMPT)}
          className="w-full rounded-lg border border-white/[0.08] py-2 text-[12px] text-white/65 hover:border-white/25 hover:text-white">
          {tr('Пусть ИИ найдёт мои повторяющиеся ошибки')}
        </button>
      )}

      {shownNotes.length === 0 && (
        <p className="text-white/35 leading-relaxed">{tr('Записей нет. Напиши выше или скажи ИИ в чате «запиши план».')}</p>
      )}
      <ul className="space-y-4">
        {shownNotes.map((n) => (
          <li key={n.id} className="border-l-2 border-white/[0.08] pl-3">
            <div className="mb-1 flex items-baseline justify-between gap-3 text-[11px] text-white/35">
              <span className="tabular-nums">
                {when(n.createdAt)}, {n.symbol}{n.price > 0 ? tr(' по {0}', formatPrice(n.price)) : ''}{n.source === 'ai' ? tr(', записал ИИ') : ''}
              </span>
              <span className="flex shrink-0 gap-3">
                <button type="button" onClick={() => onAsk(tradeReviewPrompt(n, n.symbol === symbol ? price : 0))}
                  className="text-white/60 hover:text-white">{tr('Разбери меня, Лилит')}</button>
                <button type="button" onClick={() => removeNote(n.id)} className="hover:text-white/75">{tr('Удалить')}</button>
              </span>
            </div>
            <div className="text-white/80 leading-relaxed"><RichText text={n.text} /></div>
          </li>
        ))}
      </ul>
    </div>
  )
}
