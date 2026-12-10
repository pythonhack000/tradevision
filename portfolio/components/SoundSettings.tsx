import { tr } from '../../utils/i18n'
import React, { useState } from 'react'
import { SFX_EVENTS, SFX_LABEL, sfx } from '../sound/sfx'
import { ACCENTS, applyAccent, readAccent, type AccentId } from '../accent'

/** The accent colour, and every sound of the site to tap and hear. */
export function SoundSettings() {
  const [accent, setAccent] = useState<AccentId>(readAccent)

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
        <h3 className="mb-1 text-sm font-semibold text-white">{tr('Как звучит сайт')}</h3>
        <p className="mb-3 text-xs text-[var(--text-secondary)]">
          {tr('Каждое нажатие играет следующую ноту одной мелодии. Нажми на любой звук, чтобы услышать его.')}
        </p>
        <div className="flex flex-wrap gap-2">
          {SFX_EVENTS.map((event) => (
            <button key={event} type="button" data-sfx="none" onClick={() => sfx.play(event)}
              className="rounded-lg bg-white/[0.05] px-3 py-1.5 text-xs text-white/75 hover:bg-white/[0.1] hover:text-white">
              {SFX_LABEL[event]}
            </button>
          ))}
        </div>
      </section>
    </>
  )
}
