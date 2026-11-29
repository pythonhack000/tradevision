import React, { useEffect, useMemo } from 'react'
import type { CandleData, DrawingObject } from '../../types'
import { formatPrice } from '../format'
import { judgeProjection, nextCandleTime, REPLAY_SPEEDS, REPLAY_STEP_MS, useReplay, type Verdict } from '../replay'

type Props = {
  /** Every loaded candle, including the hidden future. */
  candles: readonly CandleData[]
  drawings: readonly DrawingObject[]
  barSeconds: number
  onAskLilith: () => void
}

function verdictText(v: Verdict | null): string {
  if (!v) return 'Спроси Лилит, куда пойдёт цена, потом жми ▶ и смотри, права ли она.'
  if (v.status === 'pending') return `Лилит ждёт цель ${formatPrice(v.target)}: осталось ~${v.barsLeft} свеч.`
  if (v.status === 'hit') return `Лилит попала: цель ${formatPrice(v.target)} взята за ${v.bars} свеч.`
  if (v.reason === 'stopped') return `Мимо: цена ушла против прогноза до ${formatPrice(v.stopLevel)}, цель ${formatPrice(v.target)} не взята.`
  return `Мимо: за отведённое время до цели ${formatPrice(v.target)} не дошло, лучшее было ${formatPrice(v.reached)}.`
}

/** Controls while replaying the past: play the hidden candles one by one and judge Lilith. */
export function ReplayBar({ candles, drawings, barSeconds, onAskLilith }: Props) {
  const { mode, cutTime, startedAt, isPlaying, speed, stop, setPlaying, setSpeed, setCut } = useReplay()

  const step = () => {
    if (cutTime === null) return
    const next = nextCandleTime(candles, cutTime)
    if (next === null) setPlaying(false)
    else setCut(next)
  }

  useEffect(() => {
    if (mode !== 'on' || !isPlaying || cutTime === null) return
    const timer = setTimeout(step, REPLAY_STEP_MS / speed)
    return () => clearTimeout(timer)
  })

  const verdict = useMemo(() => {
    const path = [...drawings].reverse().find((d) => d.tool === 'aiPath' && (d.createdAt ?? 0) >= startedAt)
    if (!path?.points || cutTime === null) return null
    return judgeProjection(path.points, candles.filter((c) => c.time <= cutTime), barSeconds)
  }, [drawings, startedAt, candles, cutTime, barSeconds])

  if (mode === 'picking') {
    return (
      <div className="absolute left-1/2 top-3 z-40 -translate-x-1/2 rounded-lg bg-[#141414] px-4 py-2 text-[13px] text-white/80 shadow-[0_12px_32px_rgba(0,0,0,0.6)]">
        Кликни свечу, с которой начать реплей.{' '}
        <button type="button" onClick={stop} className="ml-2 text-white/50 hover:text-white">Отмена</button>
      </div>
    )
  }
  if (mode !== 'on') return null

  const isDone = cutTime !== null && nextCandleTime(candles, cutTime) === null
  return (
    <div className="absolute top-3 left-1/2 z-40 w-[min(560px,calc(100%-32px))] -translate-x-1/2 rounded-xl bg-[#141414] p-3 shadow-[0_12px_32px_rgba(0,0,0,0.6)]">
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <button type="button" onClick={() => setPlaying(!isPlaying)} disabled={isDone}
          className="h-8 rounded-lg bg-[var(--tb-accent)] px-3 font-medium text-black disabled:opacity-40">
          {isPlaying ? 'Пауза' : '▶ Пуск'}
        </button>
        <button type="button" onClick={step} disabled={isDone || isPlaying} className="h-8 rounded-lg bg-white/[0.06] px-3 text-white/80 hover:text-white disabled:opacity-40">
          +1 свеча
        </button>
        <div className="flex h-8 items-center rounded-lg bg-white/[0.06] p-0.5">
          {REPLAY_SPEEDS.map((s) => (
            <button key={s} type="button" onClick={() => setSpeed(s)}
              className={`h-7 rounded-md px-2 ${s === speed ? 'bg-white/[0.12] text-white' : 'text-white/50 hover:text-white'}`}>
              {s}×
            </button>
          ))}
        </div>
        <button type="button" onClick={onAskLilith} className="h-8 rounded-lg bg-white/[0.06] px-3 text-white/80 hover:text-white">
          Спросить Лилит
        </button>
        <button type="button" onClick={stop} className="ml-auto h-8 px-2 text-white/50 hover:text-white">Выйти</button>
      </div>
      <p className={`mt-2 text-[12px] ${verdict?.status === 'hit' ? 'text-[var(--tb-accent)]' : 'text-white/60'}`}>
        {isDone && !verdict ? 'Дальше будущее ещё не наступило.' : verdictText(verdict)}
      </p>
    </div>
  )
}
