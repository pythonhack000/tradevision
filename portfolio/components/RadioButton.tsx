import React, { useState } from 'react'
import { STATIONS, tuneRadio, type StationId } from '../sound/radio'
import { sfx } from '../sound/sfx'

/** Cycles through radio stations made from the owner's own audio files. */
export function RadioButton() {
  const [index, setIndex] = useState(0)
  const [failed, setFailed] = useState(false)
  const station = STATIONS[index]

  const next = async () => {
    sfx.play('move')
    const nextIndex = (index + 1) % STATIONS.length
    setIndex(nextIndex)
    const ok = await tuneRadio(STATIONS[nextIndex].id as StationId)
    setFailed(!ok)
  }

  return (
    <button
      onClick={() => void next()}
      className="flex items-center gap-2 rounded-md border border-[var(--border-color)] px-3 py-1.5 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--tb-accent)] hover:text-white"
      title="Переключить радио"
    >
      <span className={`h-1.5 w-1.5 rounded-full ${station.id === 'off' ? 'bg-[var(--text-secondary)]' : 'tb-live-dot bg-[var(--tb-accent)]'}`} />
      Радио: <span className="text-white">{station.label}</span>
      {failed && <span className="text-[var(--accent-red)]">файла нет</span>}
    </button>
  )
}
