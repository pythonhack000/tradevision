import { tr } from '../../utils/i18n'
import React, { useState } from 'react'
import { SFX_EVENTS, SFX_LABEL, SOUND_FILES, SYNTH, sfx, type SfxEvent } from '../sound/sfx'
import { ACCENTS, applyAccent, readAccent, type AccentId } from '../accent'

/** Pick which of your own files plays for each event, and the accent colour. */
export function SoundSettings() {
  const [mapping, setMapping] = useState(sfx.mapping())
  const [accent, setAccent] = useState<AccentId>(readAccent)

  const change = (event: SfxEvent, file: string) => {
    sfx.setMapping(event, file)
    setMapping(sfx.mapping())
    sfx.preview(file)
  }

  return (
    <>
      <section>
        <h3 className="mb-3 text-sm font-semibold text-white">{tr('Цвет акцента')}</h3>
        <div className="flex gap-2" role="radiogroup" aria-label={tr('Цвет акцента')}>
          {ACCENTS.map((a) => (
            <button
              key={a.id}
              role="radio"
              aria-checked={accent === a.id}
              onClick={() => {
                applyAccent(a.id)
                setAccent(a.id)
              }}
              className={`flex flex-1 flex-col items-center gap-2 rounded-lg border p-3 text-xs transition-colors ${
                accent === a.id ? 'border-white text-white' : 'border-[var(--border-color)] text-[var(--text-secondary)] hover:border-[var(--text-secondary)]'
              }`}
            >
              <span className="h-4 w-4 rounded-full" style={{ background: a.hex }} />
              {a.label}
            </button>
          ))}
        </div>
      </section>

      <section>
        <h3 className="mb-1 text-sm font-semibold text-white">{tr('Звук для каждого события')}</h3>
        <p className="mb-3 text-xs text-[var(--text-secondary)]">
          {tr('Выбери файл для каждого события. При выборе он сразу проиграется. Файлы лежат в public/sounds.')}
        </p>
        <div className="space-y-2">
          {SFX_EVENTS.map((event) => (
            <div key={event} className="flex items-center gap-3">
              <label htmlFor={`sfx-${event}`} className="flex-1 text-xs text-white">
                {SFX_LABEL[event]}
              </label>
              <select
                id={`sfx-${event}`}
                value={mapping[event]}
                onChange={(e) => change(event, e.target.value)}
                className="w-44 rounded-md border border-[var(--border-color)] bg-[var(--bg-panel)] px-2 py-1.5 text-xs text-white"
              >
                <option value={SYNTH}>{tr('встроенный')}</option>
                {SOUND_FILES.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
              <button
                onClick={() => sfx.preview(mapping[event])}
                className="rounded-md border border-[var(--border-color)] px-2 py-1.5 text-xs text-[var(--text-secondary)] hover:text-white"
                aria-label={tr('Прослушать: {0}', SFX_LABEL[event])}
              >
                ▶
              </button>
            </div>
          ))}
        </div>
      </section>
    </>
  )
}
