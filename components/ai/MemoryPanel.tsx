import { tr } from '../../utils/i18n'
import { useCallback, useEffect, useState } from 'react'
import { deleteMemory, listMemory, type MemoryItem, type MemoryKind } from '../../agent/memorySync'

const KIND_LABEL: Record<MemoryKind, string> = {
  style: tr('Стиль'),
  fact: tr('Факты'),
  conclusion: tr('Выводы'),
  lesson: tr('Уроки'),
  note: tr('Журнал'),
  knowledge: tr('Знания'),
}
const KIND_ORDER: MemoryKind[] = ['style', 'fact', 'conclusion', 'lesson', 'note']

type LoadState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; items: MemoryItem[] }

export function MemoryPanel() {
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const load = useCallback(async () => {
    setState({ status: 'loading' })
    try {
      setState({ status: 'ready', items: await listMemory() })
    } catch (error) {
      console.warn('Memory list failed', error)
      setState({ status: 'error' })
    }
  }, [])

  useEffect(() => { void load() }, [load])

  const handleDelete = async (id: string) => {
    setDeletingId(id)
    try {
      await deleteMemory(id)
      setState((s) => (s.status === 'ready' ? { status: 'ready', items: s.items.filter((i) => i.id !== id) } : s))
    } catch (error) {
      console.warn('Memory delete failed', error)
    } finally {
      setDeletingId(null)
    }
  }

  if (state.status === 'loading') return <p className="text-[11px] text-white/40">{tr('Загружаю память…')}</p>
  if (state.status === 'error') {
    return (
      <div className="space-y-2">
        <p className="text-[11px] text-white/50">{tr('Не достучалась до сервера памяти.')}</p>
        <button type="button" onClick={() => void load()} className="text-[11px] text-white/70 underline">{tr('Ещё раз')}</button>
      </div>
    )
  }
  if (!state.items.length) {
    return <p className="text-[11px] text-white/40">{tr('ИИ пока ничего о тебе не запомнил. Поболтай с Лилит или запиши что-нибудь в журнал.')}</p>
  }

  return (
    <div className="space-y-4">
      <p className="text-[10px] text-white/35">{tr('Это то, что Лилит знает о тебе. Любую запись можно стереть.')}</p>
      {KIND_ORDER.map((kind) => {
        const items = state.items.filter((i) => i.kind === kind)
        if (!items.length) return null
        return (
          <section key={kind}>
            <h4 className="mb-1.5 text-[10px] font-medium uppercase text-white/40">{KIND_LABEL[kind]} · {items.length}</h4>
            <ul className="space-y-1.5">
              {items.map((item) => (
                <li key={item.id} className="flex items-start gap-2 text-[12px] leading-snug text-white/75">
                  <span className="flex-1">
                    {item.symbol && <span className="mr-1 text-white/40">{item.symbol}</span>}
                    {item.text}
                  </span>
                  <button type="button" aria-label={tr('Стереть запись')} disabled={deletingId === item.id}
                    onClick={() => void handleDelete(item.id)}
                    className="shrink-0 px-1 text-[11px] text-white/30 hover:text-white/80 disabled:opacity-40">
                    {tr('стереть')}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
