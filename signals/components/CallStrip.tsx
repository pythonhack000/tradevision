// Every call as a stroke: up for money made, down for money lost, a dashed gap where a post is missing.
// Near targets with far stops show themselves here: a row of small wins and a few deep holes.
import { tr } from '../../utils/i18n'
import type { GradedCall } from '../check'

type Props = { calls: readonly GradedCall[]; selected: GradedCall | null; hasNumbering: boolean; presentIds: ReadonlySet<number>; onSelect: (call: GradedCall) => void }

const HEIGHT = 190
const PAD = 8
/** Strokes shorter than this many pixels would be invisible. */
const MIN_STROKE = 3

type Slot = { call: GradedCall } | { gap: number }

/** Calls in posting order with a slot for each missing post between them. */
export function slotsOf(calls: readonly GradedCall[], presentIds: ReadonlySet<number>, hasNumbering: boolean): Slot[] {
  return calls.flatMap((call, i): Slot[] => {
    const previous = calls[i - 1]?.id
    if (!hasNumbering || previous == null || call.id === null) return [{ call }]
    const between = Array.from({ length: Math.max(0, call.id - previous - 1) }, (_, k) => previous + 1 + k)
    return [...between.filter((id) => !presentIds.has(id)).map((gap) => ({ gap })), { call }]
  })
}

export function CallStrip({ calls, selected, hasNumbering, presentIds, onSelect }: Props) {
  const shown = calls.filter((c) => c.pnl !== null)
  const slots = slotsOf(shown, presentIds, hasNumbering)
  const top = Math.max(1, ...shown.map((c) => c.pnl ?? 0))
  const bottom = Math.max(1, ...shown.map((c) => -(c.pnl ?? 0)))
  const scale = (HEIGHT - 2 * PAD) / (top + bottom)
  const zero = PAD + top * scale
  return (
    <div className="flex" style={{ height: HEIGHT, backgroundImage: `linear-gradient(to bottom, transparent ${zero - 0.5}px, rgb(255 255 255 / 0.14) ${zero - 0.5}px, rgb(255 255 255 / 0.14) ${zero + 0.5}px, transparent ${zero + 0.5}px)` }}>
      {slots.map((slot) => {
        if ('gap' in slot) {
          return (
            <span key={`gap${slot.gap}`} title={tr('Пост №{0} пропал', slot.gap)} className="relative min-w-0 flex-1">
              <span className="absolute inset-y-2 left-1/2 border-l border-dashed border-white/35" />
            </span>
          )
        }
        const { call } = slot
        const pnl = call.pnl ?? 0
        const size = Math.max(MIN_STROKE, Math.abs(pnl) * scale)
        const isSelected = call === selected
        return (
          <button key={`${call.id}|${call.at}|${call.coin}`} type="button" aria-pressed={isSelected} onClick={() => onSelect(call)}
            aria-label={`${call.coin} ${call.side === 'long' ? tr('лонг') : tr('шорт')} ${pnl >= 0 ? '+' : '−'}$${Math.abs(pnl).toFixed(0)}`}
            className="group relative h-full min-w-0 flex-1 rounded-sm hover:bg-white/[0.05] aria-pressed:bg-white/[0.09]">
            <span className={`absolute left-1/2 w-[min(70%,9px)] -translate-x-1/2 rounded-[2px] ${pnl >= 0 ? 'bg-[var(--accent-green)]' : 'bg-[var(--accent-red)]'}`}
              style={{ top: pnl >= 0 ? zero - size : zero, height: size }} />
          </button>
        )
      })}
    </div>
  )
}
