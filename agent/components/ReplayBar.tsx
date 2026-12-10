import { tr } from '../../utils/i18n'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import type { CandleData, DrawingObject } from '../../types'
import { formatPrice } from '../format'
import { judgeProjection, nextCandleTime, REPLAY_SPEEDS, REPLAY_STEP_MS, useReplay, type Verdict } from '../replay'
import { fetchStats, isExamCut, recordRound, scoreLine, STUDENT_HORIZON_BARS, type Stats, type Who } from '../scoreboard'

type Props = {
  /** Every loaded candle, including the hidden future. */
  candles: readonly CandleData[]
  drawings: readonly DrawingObject[]
  symbol: string
  timeframe: string
  barSeconds: number
  onAskLilith: () => void
}

function verdictText(who: string, v: Verdict): string {
  if (v.status === 'pending') return tr('{0}: ждём цель {1}, осталось ~{2} свеч.', who, formatPrice(v.target), v.barsLeft)
  if (v.status === 'hit') return tr('{0}: в цель {1} за {2} свеч.', who, formatPrice(v.target), v.bars)
  if (v.reason === 'stopped') return tr('{0}: мимо, цена ушла против до {1}.', who, formatPrice(v.stopLevel))
  return tr('{0}: мимо, до {1} не дошло за отведённое время.', who, formatPrice(v.target))
}

/** Controls while replaying the past: the student and Lilith each call the move, then time plays. */
export function ReplayBar({ candles, drawings, symbol, timeframe, barSeconds, onAskLilith }: Props) {
  const { mode, cutTime, startCut, studentTarget, startedAt, isPlaying, speed, stop, setPlaying, setSpeed, setCut, startAiming } = useReplay()
  const [stats, setStats] = useState<Stats | null>(null)
  const recorded = useRef(new Set<string>())
  const isActive = mode === 'on' || mode === 'aiming'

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

  useEffect(() => {
    if (isActive) void fetchStats().then(setStats)
  }, [isActive])

  const known = useMemo(() => (cutTime === null ? [] : candles.filter((c) => c.time <= cutTime)), [candles, cutTime])

  const lilith = useMemo(() => {
    const path = [...drawings].reverse().find((d) => d.tool === 'aiPath' && (d.createdAt ?? 0) >= startedAt)
    return path?.points ? judgeProjection(path.points, known, barSeconds) : null
  }, [drawings, startedAt, known, barSeconds])

  const student = useMemo(() => {
    if (studentTarget === null || startCut === null) return null
    const from = candles.find((c) => c.time === startCut)
    if (!from) return null
    const points = [{ time: startCut, price: from.close }, { time: startCut + STUDENT_HORIZON_BARS * barSeconds, price: studentTarget }]
    return judgeProjection(points, known, barSeconds)
  }, [studentTarget, startCut, candles, known, barSeconds])

  const isScored = startCut !== null && isExamCut(startCut)

  // A finished call is saved once and the score refreshed.
  useEffect(() => {
    if (!isScored || startCut === null) return
    const finished: [Who, Verdict | null][] = [['lilith', lilith], ['student', student]]
    for (const [who, v] of finished) {
      if (!v || v.status === 'pending') continue
      const key = `${who}|${symbol}|${timeframe}|${startCut}`
      if (recorded.current.has(key)) continue
      recorded.current.add(key)
      void recordRound({ who, symbol, timeframe, cutTime: startCut, status: v.status }).then((ok) => ok && fetchStats().then(setStats))
    }
  }, [lilith, student, isScored, startCut, symbol, timeframe])

  if (mode === 'picking' || mode === 'aiming') {
    return (
      <div className="absolute left-1/2 top-3 z-40 -translate-x-1/2 rounded-lg bg-[#141414] px-4 py-2 text-[13px] text-white/80 shadow-[0_12px_32px_rgba(0,0,0,0.6)]">
        {mode === 'picking' ? tr('Кликни свечу, с которой начать реплей.') : tr('Кликни на графике цену, куда, по-твоему, пойдёт рынок.')}{' '}
        <button type="button" onClick={stop} className="ml-2 text-white/50 hover:text-white">{tr('Отмена')}</button>
      </div>
    )
  }
  if (mode !== 'on') return null

  const isDone = cutTime !== null && nextCandleTime(candles, cutTime) === null
  const hasStarted = cutTime !== startCut
  const lines = [
    student ? verdictText(tr('Ты'), student) : null,
    lilith ? verdictText(tr('Лилит'), lilith) : null,
  ].filter(Boolean) as string[]
  const hint = !student && !lilith
    ? tr('Поставь свой прогноз, спроси Лилит, потом жми ▶: посмотрим, кто прав.')
    : null
  const score = scoreLine(stats, timeframe)

  return (
    <div className="absolute top-3 left-1/2 z-40 w-[min(600px,calc(100%-32px))] -translate-x-1/2 rounded-xl bg-[#141414] p-3 shadow-[0_12px_32px_rgba(0,0,0,0.6)]">
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <button type="button" onClick={() => setPlaying(!isPlaying)} disabled={isDone}
          className="h-8 rounded-lg bg-[var(--tb-accent)] px-3 font-medium text-black disabled:opacity-40">
          {isPlaying ? tr('Пауза') : tr('▶ Пуск')}
        </button>
        <button type="button" onClick={step} disabled={isDone || isPlaying} className="h-8 rounded-lg bg-white/[0.06] px-3 text-white/80 hover:text-white disabled:opacity-40">
          {tr('+1 свеча')}
        </button>
        <div className="flex h-8 items-center rounded-lg bg-white/[0.06] p-0.5">
          {REPLAY_SPEEDS.map((s) => (
            <button key={s} type="button" onClick={() => setSpeed(s)}
              className={`h-7 rounded-md px-2 ${s === speed ? 'bg-white/[0.12] text-white' : 'text-white/50 hover:text-white'}`}>
              {s}×
            </button>
          ))}
        </div>
        <button type="button" onClick={startAiming} disabled={hasStarted}
          title={hasStarted ? tr('Прогноз ставится до первой свечи') : undefined}
          className="h-8 rounded-lg bg-white/[0.06] px-3 text-white/80 hover:text-white disabled:opacity-40">
          {studentTarget === null ? tr('Мой прогноз') : tr('Изменить прогноз')}
        </button>
        <button type="button" onClick={onAskLilith} className="h-8 rounded-lg bg-white/[0.06] px-3 text-white/80 hover:text-white">
          {tr('Спросить Лилит')}
        </button>
        <button type="button" onClick={stop} className="ml-auto h-8 px-2 text-white/50 hover:text-white">{tr('Выйти')}</button>
      </div>
      <div className="mt-2 space-y-0.5 text-[12px] text-white/70">
        {hint && <p>{hint}</p>}
        {lines.map((line) => <p key={line}>{line}</p>)}
        {isDone && !lines.length && <p>{tr('Дальше будущее ещё не наступило.')}</p>}
        {!isScored && <p className="text-white/45">{tr('Раунд до июля 2025: Лилит может помнить, что было дальше, в счёт не идёт.')}</p>}
        {score && <p className="pt-1 text-[var(--tb-accent)]">{score}</p>}
      </div>
    </div>
  )
}
