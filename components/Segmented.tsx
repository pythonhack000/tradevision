interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}

export function Segmented<T extends string>({ label, value, options, onChange }: SegmentedProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-2">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)}
          className={`tb-chip flex-1 ${o.value === value ? 'is-active' : ''}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const LANG_OPTIONS = [{ value: 'ru', label: 'Русский' }, { value: 'en', label: 'English' }] as const;
