import { tr } from '../../utils/i18n'
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { getRadioState, radio, STATIONS, subscribeRadio } from '../sound/radio'

const BARS = 4
const IDLE_LEVEL = 0.18

function useRadio() {
  return useSyncExternalStore(subscribeRadio, getRadioState, getRadioState)
}

/** Live equalizer: bars follow the real audio; animates only while playing. */
function Equalizer({ isPlaying }: { isPlaying: boolean }) {
  const bars = useRef<(HTMLSpanElement | null)[]>([])
  useEffect(() => {
    if (!isPlaying) {
      bars.current.forEach((b) => b && (b.style.transform = `scaleY(${IDLE_LEVEL})`))
      return
    }
    let frame = 0
    const tick = () => {
      const levels = radio.levels(BARS)
      bars.current.forEach((b, i) => {
        if (b) b.style.transform = `scaleY(${Math.max(IDLE_LEVEL, levels?.[i] ?? IDLE_LEVEL)})`
      })
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [isPlaying])

  return (
    <span className="flex h-3.5 items-end gap-[2px]" aria-hidden="true">
      {Array.from({ length: BARS }, (_, i) => (
        <span
          key={i}
          ref={(el) => {
            bars.current[i] = el
          }}
          className="block h-full w-[3px] origin-bottom rounded-[1px]"
          style={{ background: isPlaying ? 'var(--tb-accent)' : 'var(--text-secondary)', transform: `scaleY(${IDLE_LEVEL})` }}
        />
      ))}
    </span>
  )
}

const PlayIcon = () => (
  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4.5 3.2v9.6L12.5 8z" fill="currentColor" /></svg>
)
const PauseIcon = () => (
  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 3h3v10H4zM9 3h3v10H9z" fill="currentColor" /></svg>
)
const NextIcon = () => (
  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 3.5v9l6.5-4.5zM10.5 3h2v10h-2z" fill="currentColor" /></svg>
)

/** Site-wide radio: compact in the top bar, station list and volume on click. */
export function RadioPlayer() {
  const { station, isPlaying, volume, error, own } = useRadio()
  const [isOpen, setIsOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isOpen) return
    const close = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setIsOpen(false)
    }
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [isOpen])

  return (
    <div ref={root} className="relative flex items-center">
      <div className="flex h-8 items-center rounded-lg bg-white/[0.045]">
        <button
          onClick={() => void radio.toggle()}
          className="flex h-8 w-8 items-center justify-center rounded-l-lg text-[var(--text-secondary)] transition-colors hover:text-white"
          aria-label={isPlaying ? tr('Пауза радио') : tr('Включить радио')}
          data-sfx="none"
        >
          {isPlaying ? <PauseIcon /> : <PlayIcon />}
        </button>
        <button
          onClick={() => setIsOpen((v) => !v)}
          className="flex h-8 items-center gap-2 px-2 text-xs transition-colors hover:text-white"
          aria-expanded={isOpen}
          aria-haspopup="listbox"
          aria-label={tr('Радио, станция {0}', STATIONS[station].label)}
          data-sfx="open"
        >
          <Equalizer isPlaying={isPlaying} />
          <span className={`hidden w-14 truncate text-left sm:inline ${isPlaying ? 'text-white' : 'text-[var(--text-secondary)]'}`}>
            {STATIONS[station].label}
          </span>
        </button>
        <button
          onClick={() => void radio.next()}
          className="flex h-8 w-7 items-center justify-center rounded-r-lg text-[var(--text-secondary)] transition-colors hover:text-white"
          aria-label={tr('Следующая станция')}
          data-sfx="none"
        >
          <NextIcon />
        </button>
      </div>

      {isOpen && (
        <div className="animate-fade-in absolute right-0 top-10 z-50 w-64 rounded-xl bg-[#141414] p-2 shadow-[0_12px_32px_rgba(0,0,0,0.6)]">
          <ul role="listbox" aria-label={tr('Станции')}>
            {STATIONS.map((s, i) => (
              <li key={s.id} className="group">
                <button
                  role="option"
                  aria-selected={i === station}
                  onClick={() => void radio.tune(i)}
                  data-sfx="move"
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                    i === station ? 'bg-white/[0.08] text-white' : 'text-[var(--text-secondary)] hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  <span className="min-w-0">
                    {s.label}
                    {own[s.id] && <span className="block truncate text-[11px] text-[var(--text-secondary)]">{own[s.id]}</span>}
                  </span>
                  {i === station && isPlaying && <Equalizer isPlaying />}
                </button>
                <div className="flex items-center gap-3 px-3 pb-1 text-[11px] text-[var(--text-secondary)]">
                  <label className="cursor-pointer hover:text-white">
                    {own[s.id] ? tr('Заменить трек') : tr('+ свой трек')}
                    <input
                      type="file"
                      accept="audio/*"
                      className="sr-only"
                      data-sfx="none"
                      onChange={(e) => {
                        const file = e.target.files?.[0]
                        e.target.value = ''
                        if (file) void radio.setOwnTrack(i, file)
                      }}
                    />
                  </label>
                  {own[s.id] && (
                    <button type="button" onClick={() => void radio.clearOwnTrack(i)} className="hover:text-white" data-sfx="none">
                      {tr('Убрать')}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <label className="mt-2 flex items-center gap-3 px-3 py-2 text-xs text-[var(--text-secondary)]">
            {tr('Громкость')}
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={volume}
              onChange={(e) => radio.setVolume(Number(e.target.value))}
              className="tb-range flex-1"
              data-sfx="none"
              aria-label={tr('Громкость радио')}
            />
          </label>
          <p className="px-3 pb-1 text-[11px] leading-snug text-[var(--text-secondary)]">{tr('Свой трек живёт только в этом браузере и никуда не загружается.')}</p>
          {error && <p role="alert" className="px-3 pb-2 text-xs text-[var(--accent-red)]">{error}</p>}
        </div>
      )}
    </div>
  )
}
