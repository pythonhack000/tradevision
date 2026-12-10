import { LOCALE, tr } from '../../utils/i18n'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import type { CandleData, DrawingObject } from '../../types'
import { ChevronLeft, ChevronRight, Crosshair, GraduationCap, Pause, Play, Target, X } from '../../components/Icons'
import { formatPrice } from '../format'
import { judgeProjection, nextCandleTime, previousCandleTime, REPLAY_SPEEDS, REPLAY_STEP_MS, useReplay, type Verdict } from '../replay'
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

/** How many candles back the slider reaches. */
const SLIDER_BARS = 400

function verdictText(who: string, v: Verdict): string {
  if (v.status === 'pending') return tr('{0}: ждём цель {1}, осталось ~{2} свеч.', who, formatPrice(v.target), v.barsLeft)
  if (v.status === 'hit') return tr('{0}: в цель {1} за {2} свеч.', who, formatPrice(v.target), v.bars)
  if (v.reason === 'stopped') return tr('{0}: мимо, цена ушла против до {1}.', who, formatPrice(v.stopLevel))
  return tr('{0}: мимо, до {1} не дошло за отведённое время.', who, formatPrice(v.target))
}

/** Controls while replaying the past: the student and Lilith each call the move, then time plays. */
export function ReplayBar({ candles, drawings, symbol, timeframe, barSeconds, onAskLilith }: Props) {
  const { mode, cutTime, startCut, studentTarget, startedAt, isPlaying, speed, stop, pick, startPicking, setPlaying, setSpeed, setCut, startAiming } = useReplay()
  const [stats, setStats] = useState<Stats | null>(null)
  const recorded = useRef(new Set<string>())
  const isActive = mode === 'on' || mode === 'aiming'

  const step = () => {
    if (cutTime === null) return
    const next = nextCandleTime(candles, cutTime)
    if (next === null) setPlaying(false)
    else setCut(next)
  }

  const stepBack = () => {
    if (cutTime === null) return
    setPlaying(false)
    const previous = previousCandleTime(candles, cutTime)
    if (previous === null) return
    // Before the start of the round there is nothing to rewind: the round itself begins earlier.
    if (startCut !== null && previous < startCut) pick(previous)
    else setCut(previous)
  }

  useEffect(() => {
    if (mode !== 'on') return
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.closest('input:not([type=range]), textarea, select')) return
      const action = { ' ': () => setPlaying(!isPlaying), ArrowRight: step, ArrowLeft: stepBack, Escape: stop }[e.key]
      if (!action) return
      e.preventDefault()
      action()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // The live feed re-renders this several times a second; a timer rebuilt on each render never fired.
  const stepRef = useRef(step)
  stepRef.current = step
  useEffect(() => {
    if (mode !== 'on' || !isPlaying) return
    const timer = setInterval(() => stepRef.current(), REPLAY_STEP_MS / speed)
    return () => clearInterval(timer)
  }, [mode, isPlaying, speed])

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

  const dock = 'absolute bottom-10 left-[calc(50%+var(--tb-inset,0px)/2)] z-40 w-max max-w-[calc(100%-32px-var(--tb-inset,0px))] -translate-x-1/2 rounded-xl bg-[#141414] shadow-[0_12px_32px_rgba(0,0,0,0.6)]'

  if (mode === 'picking' || mode === 'aiming') {
    return (
      <div className={`${dock} px-4 py-3 text-[13px] text-white/80`}>
        {mode === 'picking' ? tr('Кликни свечу, с которой начать реплей.') : tr('Кликни на графике цену, куда, по-твоему, пойдёт рынок.')}
        <button type="button" onClick={stop} className="ml-4 text-white/50 hover:text-white">{tr('Отмена')}</button>
      </div>
    )
  }
  if (mode !== 'on' || cutTime === null) return null

  const isDone = nextCandleTime(candles, cutTime) === null
  const hasStarted = cutTime !== startCut
  const first = Math.max(0, candles.length - SLIDER_BARS)
  const at = candles.findIndex((c) => c.time === cutTime)
  const lines = [
    student ? verdictText(tr('Ты'), student) : null,
    lilith ? verdictText(tr('Лилит'), lilith) : null,
    isDone ? tr('Дальше будущее ещё не наступило.') : null,
    isScored ? null : tr('Раунд до июля 2025 в счёт не идёт.'),
    scoreLine(stats, timeframe),
  ].filter(Boolean) as string[]
  const date = new Date(cutTime * 1000).toLocaleString(LOCALE, barSeconds >= 86_400
    ? { day: 'numeric', month: 'short', year: 'numeric' }
    : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  const icon = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white/70 hover:bg-white/[0.08] hover:text-white disabled:opacity-30'
  const speedAfter = REPLAY_SPEEDS[(REPLAY_SPEEDS.indexOf(speed) + 1) % REPLAY_SPEEDS.length]

  return (
    <div className={dock}>
      {lines.length > 0 && (
        <div className="border-b border-white/[0.06] px-4 py-2 text-[12px] leading-5 text-white/70" aria-live="polite">
          {lines.map((line) => <p key={line}>{line}</p>)}
        </div>
      )}
      <div className="flex items-center gap-1 p-2">
        <button type="button" onClick={stepBack} title={tr('Свеча назад (←)')} aria-label={tr('Свеча назад (←)')} className={icon}><ChevronLeft className="h-5 w-5" /></button>
        <button type="button" onClick={() => setPlaying(!isPlaying)} disabled={isDone} title={tr('Пуск и пауза (пробел)')} aria-label={tr('Пуск и пауза (пробел)')}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--tb-accent)] text-black disabled:opacity-40">
          {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        </button>
        <button type="button" onClick={step} disabled={isDone} title={tr('Свеча вперёд (→)')} aria-label={tr('Свеча вперёд (→)')} className={icon}><ChevronRight className="h-5 w-5" /></button>
        <button type="button" onClick={() => setSpeed(speedAfter)} title={tr('Скорость')} aria-label={tr('Скорость')} className={`${icon} w-11 text-[13px] tabular-nums`}>{speed}×</button>

        <label className="mx-2 hidden items-center gap-3 md:flex">
          <span className="sr-only">{tr('Откуда играть')}</span>
          <input type="range" className="tb-range w-24 xl:w-40 2xl:w-56" min={first} max={Math.max(first, candles.length - 2)} value={Math.max(first, at)}
            onChange={(e) => pick(candles[Number(e.target.value)].time)} data-sfx="none" />
          <span className="w-24 whitespace-nowrap text-[12px] tabular-nums text-white/60">{date}</span>
        </label>

        <button type="button" onClick={startPicking} title={tr('Выбрать свечу на графике')} aria-label={tr('Выбрать свечу на графике')} className={icon}><Crosshair className="h-4 w-4" /></button>
        <button type="button" onClick={startAiming} disabled={hasStarted} title={hasStarted ? tr('Прогноз ставится до первой свечи') : undefined}
          className={`${icon} w-auto gap-2 px-3 text-[13px] ${studentTarget === null ? '' : 'text-[var(--tb-accent)]'}`}>
          <Target className="h-4 w-4" /><span className="hidden 2xl:inline">{tr('Мой прогноз')}</span>
        </button>
        <button type="button" onClick={onAskLilith} className={`${icon} w-auto gap-2 px-3 text-[13px]`}>
          <GraduationCap className="h-4 w-4" /><span className="hidden 2xl:inline">{tr('Прогноз Лилит')}</span>
        </button>
        <button type="button" onClick={stop} title={tr('Выйти (Esc)')} aria-label={tr('Выйти (Esc)')} className={icon}><X className="h-4 w-4" /></button>
      </div>
    </div>
  )
}
