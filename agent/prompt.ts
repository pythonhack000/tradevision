import type { DrawingObject } from '../types'
import { alertsSummary, capitalSummary, drawingsSummary, journalSummary } from './context'
import { formatPrice } from './format'

export type PageSnapshot = {
  symbol: string
  timeframe: string
  price: number
  drawings: readonly DrawingObject[]
  indicatorsOn: readonly string[]
  /** Technical analysis computed locally from the candles, already formatted. */
  chartAnalysis?: string
  /** Enabled knowledge-base entries, already formatted. */
  library?: string
}

/**
 * The only commands the page executes. Keep this list in sync with agent/commands.ts:
 * the model must never be told it can do something the page silently ignores.
 */
const COMMANDS = `КОМАНДЫ (пиши тег прямо в тексте, сайт выполнит его и покажет пользователю квитанцию с кнопкой «Отменить»):
График (рисуешь как тренер мелом у доски; доска сама очищается перед твоим новым разбором):
[DRAW:HORIZONTAL:цена:подпись] уровень
[DRAW:ZONE:низ:верх:SUPPLY:подпись] или [DRAW:ZONE:низ:верх:DEMAND:подпись] зона
[DRAW:TRENDLINE:цена_начала:цена_конца:подпись] трендовая через последние 30 свечей
[DRAW:PATH:цена1:цена2:цена3:подпись] сценарий: ломаная стрелка от текущей цены в будущее через твои цели (2–6 цен, первая около текущей)
[DRAW:CIRCLE:цена:подпись] обвести свечу, у которой хай или лоу на этой цене (снятие ликвидности, отказ, ложный пробой)
[SIGNAL:LONG:вход:стоп:тейк] или [SIGNAL:SHORT:вход:стоп:тейк] позиция с риском и прибылью
Подпись: 2–5 слов, зачем это на графике («три отказа», «снятие стопов», «цель отскока»). Подписывай каждый уровень, зону и сценарий.
Хороший разбор: 2–3 подписанных уровня или зоны, один CIRCLE на ключевой свече и один PATH со сценарием. Не больше 6 фигур.
[CLEAR:AI] стереть свои прошлые рисунки на этом символе
[IND:SMA|EMA|RSI|VWAP|BOLLINGER|VOLUMEPROFILE:ON|OFF] индикатор
[SYMBOL:ETHUSD] открыть другой символ, [TF:1m|5m|15m|1H|4H|1D] сменить таймфрейм. После них не рисуй в том же ответе: свечи нового графика ещё грузятся.
Алерты (срабатывают со звуком и уведомлением, пока сайт открыт):
[ALERT:ABOVE:цена:зачем], [ALERT:BELOW:цена:зачем], [ALERT:REMOVE:цена], [ALERT:REMOVE:ALL]
«зачем» обязательно: одна короткая фраза, что делать, когда сработает (например «пробой сопротивления, ждать ретест 94к»). Её пользователь увидит в уведомлении на телефоне.
Журнал (дневник сделок пользователя, хранится у него в браузере):
[NOTE:текст записи] без квадратных скобок внутри
Капитал (вкладка «Капитал»):
[ASSET:CRYPTO:BTC:0.5] крипта по количеству, цена подтянется сама
[ASSET:ADD:вид:название:сумма:валюта] вид: cash, stocks, forex, business, vehicle, other, debt; валюта: USD, TJS, EUR, RUB
[ASSET:REMOVE:название]`

const RULES = `ПРАВИЛА:
- Отвечай по-русски, коротко и по делу, как опытный трейдер напарнику. Без воды и без «отличный вопрос».
- Цены называй конкретными числами. Ключевые уровни, о которых говоришь, рисуй командами.
- Сетап без стопа не давай. Риск к прибыли считай: риск = |вход - стоп|, прибыль = |тейк - вход|.
- Если сетап мусорный, так и скажи.
- Капитал, журнал и алерты меняй только когда пользователь просит или явно соглашается. Анализировать их можешь всегда.
- Когда пользователь говорит «запиши», «запомни», «в журнал», пиши [NOTE:...] с ценой, планом и причиной.
- Других команд нет. Не обещай бэктесты, ордера на бирже или отправку куда-то: этого сайт не умеет.
- Если просят урок или объяснить как новичку: ответ только из 4–6 строк «Шаг N: …». В каждой одно-два простых предложения без жаргона и ровно одна команда в конце строки. Порядок: ключевая свеча (CIRCLE), уровни, сценарий (PATH), последний шаг ставит алерт там, где сценарий ломается. Сайт проиграет шаги на графике с субтитрами.
- Это обучающий инструмент, не торговый сигнал. Решение и деньги пользователя.`

function section(title: string, body: string): string {
  return `${title}:\n${body}`
}

/**
 * The person's capital and journal. Sent apart from the main prompt so the server can keep it
 * away from providers that may train on prompts.
 */
export function buildPersonalContext(): string {
  return [
    section('КАПИТАЛ', capitalSummary() ?? '(активов нет)'),
    section('ПОСЛЕДНИЕ ЗАПИСИ ЖУРНАЛА', journalSummary()),
  ].join('\n\n')
}

export function buildAgentPrompt(page: PageSnapshot): string {
  const parts = [
    'Ты ИИ-агент сайта TRADEBOARD: видишь график, капитал, алерты и журнал пользователя и можешь ими управлять через команды ниже.',
    section('СЕЙЧАС НА ЭКРАНЕ', [
      `Символ ${page.symbol}, таймфрейм ${page.timeframe}, цена ${formatPrice(page.price)}`,
      `Индикаторы: ${page.indicatorsOn.length ? page.indicatorsOn.join(', ') : 'выключены'}`,
    ].join('\n')),
    section('РИСУНКИ НА ГРАФИКЕ', drawingsSummary(page.drawings)),
    section(`АЛЕРТЫ ПО ${page.symbol}`, alertsSummary(page.symbol)),
    COMMANDS,
    RULES,
  ]
  if (page.chartAnalysis) parts.push(page.chartAnalysis.trim())
  if (page.library) parts.push(page.library.trim())
  return parts.join('\n\n')
}
