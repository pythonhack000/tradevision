// "Signal check": paste a call or a whole Telegram channel and see it graded on real candles next to the
// same trades opened at ordinary moments. Reading the file and the grading happen in this browser.
import { LOCALE, tr } from '../../utils/i18n'
import { useMemo, useRef, useState } from 'react'
import { candleLoader } from '../candles'
import { readAnything, type Call, type Channel } from '../channel'
import { MIN_CALLS, STAKE, UnknownCoinError, checkChannel, previewCall, type GradedCall, type Preview, type Report } from '../check'
import { formatPrice } from '../../agent/format'
import { CallStrip } from './CallStrip'
import { RateBars, percent, type RateRow } from './RateBars'

const SAMPLE_URL = `${import.meta.env.BASE_URL}sample-channel.json`
const PLACEHOLDER = '#BTCUSDT LONG\nLeverage: 10x\nEntry: market\nTP: 90000\nStop loss: 80000'

type State =
  | { step: 'input' }
  | { step: 'working'; done: number; total: number }
  | { step: 'report'; channel: Channel; report: Report }
  | { step: 'preview'; call: Call; preview: Preview }

export type SignalsViewProps = {
  onShowOnChart: (call: GradedCall) => void
  onAskLilith: (prompt: string) => void
}

const dollars = (value: number) => `${value < 0 ? '−' : '+'}$${Math.abs(value).toLocaleString(LOCALE, { maximumFractionDigits: 0 })}`
const day = (at: number) => new Date(at * 1000).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

const VERDICT: Record<Report['verdict'], string> = {
  'too-few': tr('Сделок мало, судить рано'),
  luck: tr('Не лучше случайных входов'),
  losing: tr('Не лучше случайных входов, и с комиссиями это минус'),
  hidden: tr('Красиво, только если забыть про пропавшие посты'),
  better: tr('Лучше случайных входов. Редкость'),
}

function explanation({ verdict, luck, finished, worstRate }: Report): string {
  if (verdict === 'too-few') return tr('Закрытых сделок {0}, а нужно хотя бы {1}. На таком числе любой рекорд может быть везением.', finished, MIN_CALLS)
  if (verdict === 'hidden') return tr('Если каждый пропавший пост был минусом, побед уже {0}, и это снова обычное везение.', percent(worstRate ?? 0))
  if (verdict === 'better') return tr('Случайные входы дают такой результат с шансом {0}. Прошлое не обещает будущего: проверь канал ещё раз через месяц.', chance(luck ?? 0))
  return tr('Те же сделки в случайные моменты дают не меньше побед с шансом {0}. Процент побед тут от расстояний до тейка и стопа, вклада автора не видно.', chance(luck ?? 0))
}

const chance = (p: number) => (p < 0.01 ? tr('меньше 1%') : percent(p))

const OUTCOME: Record<GradedCall['outcome']['status'], string> = {
  win: tr('дошло до первого тейка'), loss: tr('выбило по стопу'), timeout: tr('за неделю никуда не дошло, закрыто по рынку'),
  open: tr('ещё идёт'), unfilled: tr('цена не дала войти'), unclear: tr('тейк и стоп в одной минуте, не засчитано'),
}

/** What else is wrong with the channel; only the lines that apply. */
function findings(channel: Channel, report: Report): string[] {
  const unfilled = report.graded.filter((g) => g.outcome.status === 'unfilled').length
  const skipped = (reason: Report['skipped'][number]['skipped']) => report.skipped.filter((s) => s.skipped === reason).length
  return [
    channel.missing ? tr('Пропало постов: {0}. В канале номера идут подряд, значит их удалили. Если все они минусовые, побед {1}.', channel.missing, percent(report.worstRate ?? 0)) : '',
    report.editedAfterExit ? tr('Исправлено после того, как сделка закрылась: {0}.', report.editedAfterExit) : '',
    report.noStop ? tr('Без стопа: {0}. Там стопом работает ликвидация или неделя ожидания.', report.noStop) : '',
    report.liquidatedFirst ? tr('Стоп дальше ликвидации: {0}. С таким плечом биржа закроет тебя раньше стопа.', report.liquidatedFirst) : '',
    unfilled ? tr('Войти было нельзя: {0}. Цена ушла без тебя, в счёт не идут.', unfilled) : '',
    skipped('no-market') ? tr('Монеты нет на Binance: {0}. Не проверены.', skipped('no-market')) : '',
    skipped('no-data') ? tr('Свечей за эти даты нет: {0}. Не проверены.', skipped('no-data')) : '',
    skipped('no-date') ? tr('Без даты: {0}. Не проверены.', skipped('no-date')) : '',
  ].filter(Boolean)
}

function reportRows(channel: Channel, report: Report): RateRow[] {
  return [
    ...(channel.claimed !== null ? [{ label: tr('Обещают'), rate: channel.claimed, tone: 'claim' as const }] : []),
    ...(report.rate !== null ? [{ label: tr('Вышло на деле, {0} из {1}', report.wins, report.finished), rate: report.rate, tone: 'real' as const }] : []),
    ...(report.controlRate !== null ? [{ label: tr('Те же сделки в случайные моменты'), rate: report.controlRate, tone: 'plain' as const }] : []),
    ...(report.breakEven !== null ? [{ label: tr('Нужно, чтобы выйти в ноль'), rate: report.breakEven, tone: 'plain' as const }] : []),
  ]
}

function lilithPrompt(channel: Channel, report: Report): string {
  const facts = reportRows(channel, report).map((r) => `${r.label}: ${percent(r.rate)}`)
  return [
    tr('Я проверил сигнальный канал на реальных свечах:'), ...facts,
    tr('Итог по ${0} на сделку: {1}', STAKE, dollars(report.pnl)), ...findings(channel, report),
    tr('Объясни простыми словами, почему высокий процент побед тут ничего не значит и на что смотреть в следующем канале. График не трогай.'),
  ].join('\n')
}

function CallDetail({ call, onShowOnChart }: { call: GradedCall; onShowOnChart: SignalsViewProps['onShowOnChart'] }) {
  const { outcome } = call
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <p className="num text-[14px] leading-relaxed">
        <span className="font-semibold">{call.coin} {call.side === 'long' ? tr('лонг') : tr('шорт')}{call.leverage ? ` ${call.leverage}x` : ''}</span>
        <span className="text-[var(--text-secondary)]">{call.at !== null && `, ${day(call.at)}: `}</span>
        {outcome.isLiquidated ? tr('ликвидация') : OUTCOME[outcome.status]}
        {call.pnl !== null && <span className={call.pnl >= 0 ? 'text-[var(--accent-green)]' : 'text-[var(--accent-red)]'}> {dollars(call.pnl)}</span>}
        <br />
        <span className="text-[var(--text-secondary)]">
          {tr('вход {0}, тейк {1}, стоп {2}', formatPrice(outcome.entry ?? 0), formatPrice(call.targets[0]), call.stop === null ? tr('нет') : formatPrice(call.stop))}
        </span>
      </p>
      <button type="button" data-sfx="open" onClick={() => onShowOnChart(call)} className="rounded-lg bg-white/[0.08] px-4 py-2.5 text-[14px] font-medium hover:bg-white/[0.12]">
        {tr('Прокрутить на графике')}
      </button>
    </div>
  )
}

function ReportCard({ channel, report, onShowOnChart, onAskLilith, onReset }: SignalsViewProps & { channel: Channel; report: Report; onReset: () => void }) {
  const paid = report.graded.filter((g) => g.pnl !== null)
  const [selected, setSelected] = useState<GradedCall | null>(() => paid.reduce<GradedCall | null>((worst, g) => (!worst || (g.pnl ?? 0) < (worst.pnl ?? 0) ? g : worst), null))
  const lines = findings(channel, report)
  return (
    <div className="animate-fade-in">
      <p className="text-[14px] text-[var(--text-secondary)]">{channel.name ?? tr('Вставленные сообщения')}</p>
      <h2 className="tb-hand mt-2 max-w-3xl text-[44px] leading-[0.95] text-[var(--chalk)] sm:text-[60px]">{VERDICT[report.verdict]}</h2>
      <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-[var(--text-secondary)]">{explanation(report)}</p>

      <div className="mt-10 grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <RateBars rows={reportRows(channel, report)} />
        {paid.length > 0 && (
          <section aria-label={tr('Сделки по порядку')}>
            <p className="flex items-baseline justify-between gap-4">
              <span className="text-[14px] text-[var(--text-secondary)]">{tr('По ${0} в каждую сделку с их плечом', STAKE)}</span>
              <span className={`tb-hand num text-[34px] leading-none ${report.pnl >= 0 ? 'text-[var(--accent-green)]' : 'text-[var(--accent-red)]'}`}>{dollars(report.pnl)}</span>
            </p>
            <div className="mt-3"><CallStrip calls={report.graded} selected={selected} hasNumbering={channel.missing !== null} presentIds={channel.ids} onSelect={setSelected} /></div>
            {selected && <div className="mt-4"><CallDetail call={selected} onShowOnChart={onShowOnChart} /></div>}
          </section>
        )}
      </div>

      {lines.length > 0 && (
        <ul className="mt-12 max-w-3xl space-y-3 text-[15px] leading-relaxed">
          {lines.map((line) => <li key={line}>{line}</li>)}
        </ul>
      )}
      <div className="mt-10 flex flex-wrap items-center gap-3">
        <button type="button" data-sfx="open" onClick={() => onAskLilith(lilithPrompt(channel, report))} className="rounded-xl bg-white px-4 py-2.5 text-[14px] font-semibold text-black hover:bg-white/90">
          {tr('Разобрать с Лилит')}
        </button>
        <button type="button" onClick={onReset} className="rounded-xl px-4 py-2.5 text-[14px] text-[var(--text-secondary)] hover:text-white">{tr('Проверить другой')}</button>
      </div>
    </div>
  )
}

function PreviewCard({ call, preview, onReset }: { call: Call; preview: Preview; onReset: () => void }) {
  const { control, breakEven } = preview
  const rows: RateRow[] = [
    ...(control ? [{ label: tr('Столько раз эта сделка сработала за прошлый месяц в случайные моменты'), rate: control.rate, tone: 'real' as const }] : []),
    ...(breakEven !== null ? [{ label: tr('Нужно, чтобы выйти в ноль'), rate: breakEven, tone: 'plain' as const }] : []),
  ]
  const title = preview.stop === null ? tr('Без стопа тут нечего считать')
    : control && breakEven !== null && control.rate >= breakEven ? tr('В прошлом месяце такое окупалось и без сигнала') : tr('Автор должен быть сильно лучше случая')
  return (
    <div className="animate-fade-in">
      <p className="num text-[14px] text-[var(--text-secondary)]">
        {call.coin} {call.side === 'long' ? tr('лонг') : tr('шорт')}{call.leverage ? ` ${call.leverage}x` : ''}: {tr('вход {0}, тейк {1}, стоп {2}', formatPrice(preview.entry), formatPrice(preview.target), call.stop === null ? tr('нет') : formatPrice(call.stop))}
      </p>
      <h2 className="tb-hand mt-2 max-w-3xl text-[44px] leading-[0.95] text-[var(--chalk)] sm:text-[60px]">{title}</h2>
      <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-[var(--text-secondary)]">
        {tr('До тейка {0}%, ', (preview.toTarget * 100).toFixed(1))}
        {preview.toStop === null ? tr('а стопа нет: теряешь, пока не надоест.')
          : preview.isLiquidation ? tr('до ликвидации {0}%: с этим плечом она раньше стопа.', (preview.toStop * 100).toFixed(1))
            : tr('до стопа {0}%. Один минус съедает {1} плюсов.', (preview.toStop * 100).toFixed(1), (preview.toStop / preview.toTarget).toLocaleString(LOCALE, { maximumFractionDigits: 1 }))}
      </p>
      <div className="mt-10 max-w-xl"><RateBars rows={rows} /></div>
      <p className="mt-8 max-w-2xl text-[14px] leading-relaxed text-[var(--text-secondary)]">{tr('Один сигнал ничего не говорит об авторе. Закинь весь канал, и будет видно, стоит ли ему верить.')}</p>
      <button type="button" onClick={onReset} className="mt-6 rounded-xl bg-white px-4 py-2.5 text-[14px] font-semibold text-black hover:bg-white/90">{tr('Проверить другой')}</button>
    </div>
  )
}

export function SignalsView({ onShowOnChart, onAskLilith }: SignalsViewProps) {
  const [text, setText] = useState('')
  const [state, setState] = useState<State>({ step: 'input' })
  const [error, setError] = useState<string | null>(null)
  const load = useMemo(candleLoader, [])
  const fileRef = useRef<HTMLInputElement>(null)

  const fail = (message: string) => { setError(message); setState({ step: 'input' }) }

  const check = async (source: string) => {
    setError(null)
    let channel: Channel
    try {
      channel = readAnything(source)
    } catch (e) {
      console.warn('Signal text not read', e)
      return fail(tr('Это не экспорт чата из Telegram. Нужен файл result.json.'))
    }
    const [first] = channel.calls
    if (!first) return fail(tr('Не нашёл тут ни одного сигнала. Нужны монета и тейк, например: BTC long 85000 тейк 90000 стоп 80000.'))
    const total = channel.calls.length
    setState({ step: 'working', done: 0, total })
    try {
      if (channel.calls.every((c) => c.at === null)) setState({ step: 'preview', call: first, preview: await previewCall(first, Date.now() / 1000, load) })
      else setState({ step: 'report', channel, report: await checkChannel(channel, load, (done) => setState({ step: 'working', done, total })) })
    } catch (e) {
      console.warn('Signal check failed', e)
      fail(e instanceof UnknownCoinError ? tr('{0} не торгуется на Binance, проверить не на чем.', e.message) : tr('Биржа не отдала свечи. Подожди минуту и попробуй ещё раз.'))
    }
  }

  const openSample = async () => {
    const res = await fetch(SAMPLE_URL)
    if (!res.ok) return fail(tr('Пример не загрузился. Обнови страницу.'))
    await check(await res.text())
  }

  const reset = () => { setText(''); setState({ step: 'input' }) }

  return (
    <div className="h-full w-full overflow-y-auto bg-[var(--bg-primary)] text-white">
      <div className="mx-auto max-w-[1160px] px-4 pb-28 pt-8 sm:px-10 sm:pt-12">
        {state.step === 'input' && (
          <div className="animate-fade-in max-w-2xl">
            <h2 className="tb-hand text-[44px] leading-[0.95] text-[var(--chalk)] sm:text-[60px]">{tr('Тебе продают сигналы?')}</h2>
            <p className="mt-4 text-[15px] leading-relaxed text-[var(--text-secondary)]">
              {tr('Закинь канал сюда, пока не заплатил. Я прогоню каждый сигнал по настоящим свечам и сравню с теми же сделками, открытыми наугад.')}
            </p>
            <form onSubmit={(e) => { e.preventDefault(); void check(text) }}>
              <label htmlFor="signal-text" className="mt-8 block text-[14px]">{tr('Сообщения из канала или один сигнал')}</label>
              <textarea id="signal-text" value={text} onChange={(e) => setText(e.target.value)} placeholder={PLACEHOLDER} rows={7} spellCheck={false}
                className="num mt-2 w-full resize-y rounded-xl border border-white/10 bg-white/[0.04] p-4 text-[16px] leading-relaxed placeholder:text-white/30 sm:text-[15px]" />
              {error && <p role="alert" className="mt-3 text-[14px] text-[var(--accent-red)]">{error}</p>}
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button type="submit" disabled={!text.trim()} className="h-12 rounded-lg bg-[var(--tb-accent)] px-6 text-[15px] font-semibold text-black disabled:opacity-40">{tr('Проверить')}</button>
                <button type="button" onClick={() => fileRef.current?.click()} className="h-12 rounded-lg bg-white/[0.08] px-5 text-[15px] font-medium hover:bg-white/[0.12]">{tr('Открыть экспорт Telegram')}</button>
                <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" aria-label={tr('Открыть экспорт Telegram')}
                  onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void file.text().then(check) }} />
              </div>
            </form>
            <p className="mt-8 text-[14px] leading-relaxed text-[var(--text-secondary)]">
              {tr('Нет канала под рукой? ')}
              <button type="button" onClick={() => void openSample()} className="text-white underline decoration-[var(--tb-accent)] decoration-2 underline-offset-4">{tr('Проверь выдуманный')}</button>
              {tr(': цены настоящие, а лонг или шорт решала монетка.')}
            </p>
            <details className="mt-4 text-[14px] leading-relaxed text-[var(--text-secondary)]">
              <summary className="w-fit cursor-pointer hover:text-white">{tr('Как сохранить канал в файл')}</summary>
              <p className="mt-2">{tr('Telegram на компьютере: открой канал, три точки, «Экспорт истории чата», сними галочки с фото и видео, формат JSON. Получится result.json. Он читается прямо в браузере и никуда не отправляется.')}</p>
            </details>
          </div>
        )}
        {state.step === 'working' && (
          <div role="status" className="max-w-2xl">
            <p className="tb-hand text-[44px] leading-none text-[var(--chalk)]">{tr('Гоняю по свечам…')}</p>
            <p className="num mt-3 text-[15px] text-[var(--text-secondary)]">{tr('{0} из {1}', state.done, state.total)}</p>
            <div className="tb-loading-line mt-6" aria-hidden="true" />
          </div>
        )}
        {state.step === 'report' && <ReportCard channel={state.channel} report={state.report} onShowOnChart={onShowOnChart} onAskLilith={onAskLilith} onReset={reset} />}
        {state.step === 'preview' && <PreviewCard call={state.call} preview={state.preview} onReset={reset} />}
        <p className="mt-14 max-w-3xl border-t border-white/[0.08] pt-5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
          {tr('Это обучение, не финансовый совет. Победа считается по первому тейку, комиссия 0,1% на вход и на выход, свечи спота Binance, сделка живёт до недели. Удалённый пост мог быть чем угодно, не только сигналом.')}{' '}
          <a href="https://github.com/pythonhack000/tradevision/blob/main/backtest/results/channels.md" target="_blank" rel="noopener noreferrer" className="text-white underline decoration-white/30 underline-offset-4">{tr('Как мы проверяли саму проверку')}</a>
        </p>
      </div>
    </div>
  )
}
