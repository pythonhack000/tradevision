import { tr } from '../../utils/i18n'
import { useId, type ReactNode } from 'react'

export const INPUT_CLASS =
  'w-full rounded-lg border border-line bg-white/[0.03] px-3 py-2.5 text-fg outline-none transition-colors focus:border-white/30 num placeholder:text-mute'

type FieldProps = {
  label: string
  children: (id: string) => ReactNode
  hint?: string
}

export function Field({ label, children, hint }: FieldProps) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-[12px] text-mute">
        {label}
      </label>
      {children(id)}
      {hint && <span className="text-[11px] text-mute">{hint}</span>}
    </div>
  )
}

export function parsePositive(raw: string): number | null {
  const n = Number(raw.replace(',', '.').replace(/\s/g, ''))
  return Number.isFinite(n) && n > 0 ? n : null
}

export function parseOptional(raw: string): number | undefined | null {
  if (raw.trim() === '') return undefined
  const n = Number(raw.replace(',', '.').replace(/\s/g, ''))
  return Number.isFinite(n) && n >= 0 ? n : null
}

export function FormActions({ error, onCancel }: { error: string | null; onCancel?: () => void }) {
  return (
    <div className="col-span-full mt-2 flex items-center gap-6">
      <button type="submit" data-sfx="none" className="rounded-lg bg-white px-4 py-2 text-[13px] font-medium text-black hover:bg-white/90 transition-colors">
        {tr('Сохранить')}
      </button>
      {onCancel && (
        <button type="button" onClick={onCancel} className="text-mute hover:text-fg">
          {tr('Отмена')}
        </button>
      )}
      {error && (
        <span role="alert" className="text-down text-xs">
          {error}
        </span>
      )}
    </div>
  )
}
