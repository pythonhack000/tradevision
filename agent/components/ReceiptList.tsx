import { tr } from '../../utils/i18n'
import type { Receipt } from '../executor'
import type { ParsedCommand } from '../commands'
import { describeCommand } from '../describe'

type Props = {
  receipts: readonly Receipt[]
  pending: readonly ParsedCommand[]
  onUndo: (receipt: Receipt) => void
  onRun: (parsed: ParsedCommand) => void
}

/** What the agent did for one reply: done actions with undo, failed ones, and ones waiting for a tap. */
export function ReceiptList({ receipts, pending, onUndo, onRun }: Props) {
  if (receipts.length === 0 && pending.length === 0) return null
  return (
    <ul className="mt-1.5 space-y-px border-l-2 border-[var(--tb-accent)] pl-2.5" aria-label={tr('Действия ИИ')}>
      {receipts.map((r) => (
        <li key={r.key} className="flex items-center justify-between gap-3 text-[12px] leading-6">
          <span className={r.undone ? 'text-white/25 line-through' : r.ok ? 'text-white/70' : 'text-white/35'}>
            {r.ok ? r.label : tr('Не вышло: {0}', r.label)}
          </span>
          {r.ok && r.undo && !r.undone && (
            <button type="button" onClick={() => onUndo(r)} className="shrink-0 text-white/30 hover:text-white/80">
              {tr('Отменить')}
            </button>
          )}
        </li>
      ))}
      {pending.map((p) => (
        <li key={p.key} className="flex items-center justify-between gap-3 text-[12px] leading-6">
          <span className="text-white/45">{describeCommand(p.command)}</span>
          <button type="button" onClick={() => onRun(p)} className="shrink-0 text-[var(--tb-accent)] hover:brightness-125">
            {tr('Выполнить')}
          </button>
        </li>
      ))}
    </ul>
  )
}
