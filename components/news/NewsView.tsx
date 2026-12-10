// The news screen: this week's economic calendar (ForexFactory) and the crypto feed with Lilith's
// read of it. Trades and the chart symbol light up the events that can move them.
import { LOCALE, tr } from '../../utils/i18n'
import React, { useEffect, useMemo, useState } from 'react'
import { useTrading } from '../../portfolio/trading/tradingStore'
import {
  calendarDays, currenciesFor, DIRECTION_LABEL, fearGreedLabel, isNewsStale, loadNews, nextImportant, savedNews, scoreText, untilText,
  type CalendarEvent, type Direction, type News,
} from '../../services/news'
import { moodInVoice, needsRewrite } from '../../services/newsVoice'

const REFRESH_MS = 5 * 60_000
/** The server is cooking a newer copy: ask again this often, this many times. */
const STALE_RETRY_MS = 20_000
const STALE_RETRIES = 3
const SKELETON_ROWS = [72, 54, 83, 61, 46, 77, 58] as const
const CLOCK_MS = 30_000
const HEADLINES_SHOWN = 25

type Tab = 'calendar' | 'crypto'

interface NewsViewProps {
  currentSymbol: string
  onAskLilith: (prompt: string) => void
}

const DIRECTION_COLOR: Record<Direction, string> = {
  up: 'text-[var(--accent-green)]', down: 'text-[var(--accent-red)]', flat: 'text-[var(--text-secondary)]',
}

const time = (at: number) => new Date(at).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' })

function ago(at: number, now: number): string {
  const minutes = Math.max(1, Math.round((now - at) / 60_000))
  if (minutes < 60) return tr('{0} мин назад', minutes)
  const hours = Math.round(minutes / 60)
  return hours < 24 ? tr('{0} ч назад', hours) : tr('{0} д назад', Math.round(hours / 24))
}

function ImpactMark({ impact }: { impact: CalendarEvent['impact'] }) {
  const label = impact === 'High' ? tr('Сильная') : impact === 'Medium' ? tr('Средняя') : tr('Слабая')
  const style = impact === 'High' ? 'bg-[var(--tb-accent)]' : impact === 'Medium' ? 'border border-[var(--tb-accent)]' : 'bg-white/15'
  return <span role="img" aria-label={tr('{0} новость', label)} title={label} className={`inline-block h-2 w-2 shrink-0 rounded-full ${style}`} />
}

function CalendarTab({ events, watched, now }: { events: CalendarEvent[]; watched: Set<string>; now: number }) {
  const [isImportantOnly, setIsImportantOnly] = useState(true)
  const days = useMemo(() => calendarDays(events, isImportantOnly), [events, isImportantOnly])
  const next = nextImportant(events, now)
  if (!events.length) return <p className="text-sm text-[var(--text-secondary)]">{tr('Календарь сейчас не отвечает. Загляни через пару минут.')}</p>
  return (
    <div>
      {next && (
        <p className="mb-6 text-[15px]">
          <span className="text-[var(--text-secondary)]">{tr('Следующая сильная: ')}</span>
          <span className="font-semibold">{next.currency} {next.title}</span>
          <span className="text-[var(--tb-accent)]"> {untilText(next.at, now)}</span>
          {watched.has(next.currency) && <span className="text-[var(--text-secondary)]">{tr(' · бьёт по твоим сделкам')}</span>}
        </p>
      )}
      <label className="mb-4 flex w-fit cursor-pointer items-center gap-2 text-[13px] text-[var(--text-secondary)]">
        <input type="checkbox" checked={isImportantOnly} onChange={(e) => setIsImportantOnly(e.target.checked)} className="accent-[var(--tb-accent)]" />
        {tr('Только сильные новости')}
      </label>
      {days.map((day) => (
        <section key={day.key} className="mb-6">
          <h3 className="mb-2 text-[13px] text-[var(--text-secondary)] first-letter:uppercase">{day.label}</h3>
          <ul className="divide-y divide-white/[0.06]">
            {day.events.map((e) => {
              const isPast = e.at < now
              const isMine = watched.has(e.currency)
              return (
                <li key={`${e.at}${e.currency}${e.title}`} className={`flex items-baseline gap-3 py-2.5 text-[14px] ${isPast ? 'opacity-45' : ''}`}>
                  <span className="w-11 shrink-0 tabular-nums text-[var(--text-secondary)]">{time(e.at)}</span>
                  <ImpactMark impact={e.impact} />
                  <span className={`w-9 shrink-0 font-semibold ${isMine ? 'text-[var(--tb-accent)]' : ''}`}>{e.currency}</span>
                  <span className="min-w-0 flex-1">
                    {e.title}
                    {(e.forecast || e.previous) && (
                      <span className="ml-2 text-[12px] text-[var(--text-secondary)]">
                        {e.forecast && tr('прогноз {0}', e.forecast)}{e.forecast && e.previous && ', '}{e.previous && tr('было {0}', e.previous)}
                      </span>
                    )}
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      <p className="text-[12px] text-[var(--text-secondary)]">{tr('Время твоё местное. Источник: ForexFactory.')}</p>
    </div>
  )
}

/** Lilith's read in the person's language and manners. Null until it is ready or when there is none. */
function useMood(source: NonNullable<News['crypto']>['mood'] | undefined) {
  const [mood, setMood] = useState(needsRewrite ? null : source ?? null)
  const key = source?.summary
  useEffect(() => {
    let isActive = true
    setMood(needsRewrite ? null : source ?? null)
    if (source && needsRewrite) void moodInVoice(source).then((m) => { if (isActive) setMood(m) })
    return () => { isActive = false }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return mood
}

function CryptoTab({ news, now, onAskLilith }: { news: News['crypto']; now: number; onAskLilith: NewsViewProps['onAskLilith'] }) {
  const mood = useMood(news?.mood)
  if (!news) return <p className="text-sm text-[var(--text-secondary)]">{tr('Ленты сейчас молчат. Загляни через пару минут.')}</p>
  const { fearGreed } = news
  const { direction } = news.mood ?? {}
  const score = scoreText(news.score, now)
  const ask = () => onAskLilith(mood
    ? tr('Ты написала по крипто-новостям: «{0}». Разбери, как это бьёт по графику, который у меня открыт, и стоит ли сейчас что-то делать.', mood.summary)
    : tr('Разбери свежие крипто-новости и скажи, куда клонит рынок.'))
  return (
    <div>
      <section className="mb-8">
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
          {direction && (
            <p className="text-[28px] font-semibold leading-none">
              {tr('Фон: ')}<span className={DIRECTION_COLOR[direction]}>{DIRECTION_LABEL[direction]}</span>
            </p>
          )}
          {fearGreed && (
            <p className="text-[14px] text-[var(--text-secondary)]">
              {tr('Страх и жадность: ')}<span className="font-semibold text-white tabular-nums">{fearGreed.value}</span>, {fearGreedLabel(fearGreed.label)}
            </p>
          )}
        </div>
        {score && <p className="mt-2 text-[13px] text-[var(--text-secondary)]">{score}</p>}
        {mood ? (
          <>
            <p className="mt-4 max-w-2xl whitespace-pre-line text-[15px] leading-relaxed">{mood.summary}</p>
            {mood.coins.length > 0 && (
              <ul className="mt-4 space-y-1.5">
                {mood.coins.map((c) => (
                  <li key={c.symbol} className="flex gap-3 text-[14px]">
                    <span className="w-14 shrink-0 font-semibold">{c.symbol}</span>
                    <span className={`w-14 shrink-0 ${DIRECTION_COLOR[c.direction]}`}>{DIRECTION_LABEL[c.direction]}</span>
                    <span className="text-[var(--text-secondary)]">{c.why}</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <p className="mt-4 text-sm text-[var(--text-secondary)]">{news.mood ? tr('Лилит переписывает вывод под тебя…') : tr('Лилит ещё не разобрала ленту, вывод появится при следующем обновлении.')}</p>
        )}
        <div className="mt-5 flex flex-wrap items-center gap-4">
          <button type="button" data-sfx="open" onClick={ask} className="rounded-xl bg-white px-4 py-2.5 text-[14px] font-semibold text-black hover:bg-white/90">
            {tr('Обсудить с Лилит')}
          </button>
          <span className="text-[12px] text-[var(--text-secondary)]">{tr('Это настроение заголовков, а не сигнал на вход. Обновлено ')}{ago(news.updatedAt, now)}.</span>
        </div>
      </section>
      <ul className="divide-y divide-white/[0.06]">
        {news.headlines.slice(0, HEADLINES_SHOWN).map((h) => (
          <li key={h.link} className="py-2.5">
            <a href={h.link} target="_blank" rel="noopener noreferrer" className="text-[14px] hover:text-[var(--tb-accent)]">{h.title}</a>
            <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">{h.source} · {ago(h.at, now)}</p>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-[12px] text-[var(--text-secondary)]">{tr('Источники: ')}{news.sources.join(', ')}.</p>
    </div>
  )
}

/** A thin running line and a word: something is happening, even when the old news are already on screen. */
function LoadingLine({ isFirst }: { isFirst: boolean }) {
  return (
    <div role="status" className="mb-6">
      <div className="tb-loading-line" aria-hidden="true" />
      <p className={isFirst ? 'tb-hand mt-4 text-[26px] leading-tight' : 'mt-2 text-[12px] text-[var(--text-secondary)]'}>
        {isFirst ? tr('Гружу новости…') : tr('Обновляю новости…')}
      </p>
    </div>
  )
}

/** The rows the news will fill. */
function NewsSkeleton() {
  return (
    <ul aria-hidden="true" className="divide-y divide-white/[0.06]">
      {SKELETON_ROWS.map((width, i) => (
        <li key={width} className="tb-skeleton flex items-center gap-3 py-3.5" style={{ animationDelay: `${i * 90}ms` }}>
          <span className="h-3 w-11 rounded bg-white/10" />
          <span className="h-2 w-2 rounded-full bg-white/10" />
          <span className="h-3 w-9 rounded bg-white/10" />
          <span className="h-3 rounded bg-white/10" style={{ width: `${width * 0.6}%` }} />
        </li>
      ))}
    </ul>
  )
}

export function NewsView({ currentSymbol, onAskLilith }: NewsViewProps) {
  const positions = useTrading((s) => s.positions)
  const [tab, setTab] = useState<Tab>('calendar')
  const [news, setNews] = useState<News | null>(savedNews)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    let isActive = true
    let retry: ReturnType<typeof setTimeout> | undefined
    const load = (triesLeft = STALE_RETRIES, isForced = false): Promise<void> => {
      setIsLoading(true)
      clearTimeout(retry)
      return loadNews(Date.now(), isForced).then((n) => {
        if (!isActive) return
        setNews(n)
        setError(null)
        const isCooking = isNewsStale(n) && triesLeft > 0
        setIsLoading(isCooking)
        if (isCooking) retry = setTimeout(() => void load(triesLeft - 1, true), STALE_RETRY_MS)
      }).catch((e: unknown) => {
        console.warn('News load failed', e)
        if (!isActive) return
        setIsLoading(false)
        setError(tr('Новости не загрузились. Проверь интернет, я попробую ещё раз через пять минут.'))
      })
    }
    void load()
    const refresh = setInterval(() => void load(), REFRESH_MS)
    const clock = setInterval(() => setNow(Date.now()), CLOCK_MS)
    return () => { isActive = false; clearTimeout(retry); clearInterval(refresh); clearInterval(clock) }
  }, [])

  const watched = useMemo(
    () => new Set([currentSymbol, ...positions.map((p) => p.symbol)].flatMap(currenciesFor)),
    [currentSymbol, positions],
  )

  return (
    <div className="h-full w-full overflow-y-auto bg-[var(--bg-primary)] text-white">
      <div className="animate-fade-in mx-auto max-w-3xl px-4 pb-28 pt-8 sm:px-8">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <h2 className="text-[28px] font-semibold">{tr('Новости')}</h2>
          <div role="tablist" aria-label={tr('Раздел новостей')} className="flex gap-5 text-[14px]">
            {(['calendar', 'crypto'] as const).map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
                className={`relative pb-1 ${tab === t ? 'text-white' : 'text-[var(--text-secondary)] hover:text-white'}`}>
                {t === 'calendar' ? tr('Календарь') : tr('Крипта')}
                {tab === t && <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[var(--tb-accent)]" aria-hidden="true" />}
              </button>
            ))}
          </div>
        </header>
        {error && <p role="alert" className="mb-4 text-sm text-[var(--accent-red)]">{error}</p>}
        {isLoading && <LoadingLine isFirst={!news} />}
        {!news && isLoading && <NewsSkeleton />}
        {news && tab === 'calendar' && <CalendarTab events={news.calendar} watched={watched} now={now} />}
        {news && tab === 'crypto' && <CryptoTab news={news.crypto} now={now} onAskLilith={onAskLilith} />}
      </div>
    </div>
  )
}
