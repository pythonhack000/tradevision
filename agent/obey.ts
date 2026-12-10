import type { CandleData } from '../types'
import { boardLevels, boardScenario, priceTag, type TrendDirection } from './board'
import { parseCommands, type AgentCommand } from './commands'

/**
 * Free models argue, forget and refuse. When the person plainly asked for something the site can do
 * and the reply did not do it, the missing command is added here.
 */
type Rule = { asks: RegExp; done: (c: AgentCommand) => boolean; tags: (b: BoardFacts, question: string) => readonly string[] }
type BoardFacts = { candles: readonly CandleData[]; trend: TrendDirection; price: number }

const OPEN = String.raw`(?:покаж|откр[оы]|перейд|зайд|отвед|перекл|давай в|go to|open|show|take me|switch to)[^.?!\n]{0,40}`
const DRAW = String.raw`(?:нарис|рису|покаж|отмет|постро|провед|найди|ищи|обвед|добав|draw|mark|plot|show|find|add)[^.?!\n]{0,70}`
const re = (verb: string, noun: string) => new RegExp(`${verb}(?:${noun})`, 'iu')
const figure = (name: string) => (c: AgentCommand) => c.type === 'FIGURE' && c.figure === name
const goes = (place: string) => (c: AgentCommand) => c.type === 'GO' && c.place === place

const DOODLE_WORDS: readonly (readonly [RegExp, string])[] = [
  [/ракет|rocket/iu, 'rocket'], [/череп|skull/iu, 'skull'], [/корон|crown/iu, 'crown'], [/бомб|bomb/iu, 'bomb'], [/огонь|огн[ея]|пламя|fire/iu, 'fire'], [/деньг|бабл|доллар|money/iu, 'money'],
]
const doodleIn = (q: string) => DOODLE_WORDS.find(([word]) => word.test(q))?.[1]

const DRAW_RULES: readonly Rule[] = [
  {
    asks: /(?:нарис|рису|draw)[^.?!\n]{0,40}(?:ракет|череп|корон|бомб|огонь|огн[ея]|пламя|деньг|бабл|доллар|rocket|skull|crown|bomb|fire|money)/iu,
    done: (c) => c.type === 'DOODLE',
    tags: (_, q) => [`[DRAW:DOODLE:${doodleIn(q)}]`],
  },
  { asks: re(DRAW, 'треуг|канал|клин|флаг|фигур|паттерн|triangle|channel|wedge|flag|pattern'), done: figure('FIGURE'), tags: () => ['[DRAW:FIGURE]'] },
  { asks: re(DRAW, 'фиб|fib'), done: figure('FIB'), tags: () => ['[DRAW:FIB]'] },
  { asks: re(DRAW, 'тренд(?:овую|овые|а)|лини[юи] тренда|trend ?line'), done: figure('TREND'), tags: () => ['[DRAW:TREND]'] },
  { asks: re(DRAW, 'структур|структуру|structure|swings|свинг'), done: figure('STRUCTURE'), tags: () => ['[DRAW:STRUCTURE]'] },
  {
    asks: re(DRAW, 'уровн|поддержк|сопротивлен|levels?|support|resistance'),
    done: (c) => c.type === 'HORIZONTAL' || c.type === 'ZONE',
    tags: (b) => {
      const levels = boardLevels(b.candles)
      const near = [levels.find((l) => l.price > b.price), [...levels].reverse().find((l) => l.price < b.price)]
      return near.flatMap((l) => (l ? [`[DRAW:HORIZONTAL:${priceTag(l.price)}:${l.price > b.price ? 'сопротивление' : 'поддержка'}]`] : []))
    },
  },
  {
    asks: /(?:где|куда|откуда|точк[уи]|покаж|отмет|нарис|where|show|mark)[^.?!\n]{0,40}(?:купи|покупа|вход|войти|заход|лонг|шорт|прода[тв]|buy|entry|enter|long|short|sell)/iu,
    done: (c) => c.type === 'TRADE' || c.type === 'SIGNAL',
    tags: (_, q) => [`[DRAW:TRADE:${/шорт|прода|short|sell/iu.test(q) ? 'SHORT' : 'LONG'}]`],
  },
  {
    asks: /куда (?:пойд|цена|полет)|прогноз|сценари|разбери график|forecast|where.{0,20}going|scenario/iu,
    done: (c) => c.type === 'PATH',
    tags: (b) => {
      const s = boardScenario(b.candles, b.trend)
      return s ? [`[DRAW:PATH:${s.path.map(priceTag).join(':')}]`] : []
    },
  },
]

const SITE_RULES: readonly Rule[] = [
  { asks: re(OPEN, 'капитал|кошел|портфел|деньги|активы|capital|wallet|portfolio|net worth'), done: goes('CAPITAL'), tags: () => ['[GO:CAPITAL]'] },
  { asks: re(OPEN, 'новост|news'), done: goes('NEWS'), tags: () => ['[GO:NEWS]'] },
  { asks: re(OPEN, 'журнал|дневник|journal'), done: goes('JOURNAL'), tags: () => ['[GO:JOURNAL]'] },
  { asks: re(OPEN, 'настройк|settings'), done: goes('SETTINGS'), tags: () => ['[GO:SETTINGS]'] },
  { asks: /(?:обнови|refresh)[^.?!\n]{0,20}(?:кошел|баланс|wallet|balance)/iu, done: (c) => c.type === 'WALLET_REFRESH', tags: () => ['[WALLET:REFRESH]'] },
  { asks: /(?:скрой|спрячь|hide)[^.?!\n]{0,25}(?:сумм|баланс|деньги|капитал|amounts?|balance|money)/iu, done: (c) => c.type === 'SET' && c.key === 'PRIVACY', tags: () => ['[SET:PRIVACY:ON]'] },
  { asks: /(?:скрин|снимок|фото графика|screenshot)/iu, done: (c) => c.type === 'SHOT', tags: () => ['[SHOT:SAVE]'] },
  {
    asks: /(?:сотри|очисти|убери|удали|вытри|erase|clear|wipe|remove)[^.?!\n]{0,30}(?:рисун|график|доск|вс[её]|лини|drawings?|chart|board|everything|lines)/iu,
    done: (c) => c.type === 'ERASE' || c.type === 'CLEAR_AI',
    tags: (_, q) => (/капитал|алерт|кошел|журнал|capital|alert|wallet|journal/iu.test(q) ? [] : ['[ERASE:ALL]']),
  },
]

const REFUSES = /(?:^|\s)(?:не\s+(?:надо|нужно|рисуй|открывай|показывай)|don'?t|do not)(?:\s|$)/iu
const MOVES = (c: AgentCommand) => c.type === 'SYMBOL' || c.type === 'TIMEFRAME'

/** The reply with everything the person asked for and the model left out. */
export function obey(reply: string, question: string, facts: BoardFacts): string {
  if (REFUSES.test(question)) return reply
  const commands = parseCommands(reply).map((c) => c.command)
  // After a symbol change the candles on screen are about to be other ones: nothing to measure yet.
  const rules = commands.some(MOVES) || !facts.candles.length ? SITE_RULES : [...DRAW_RULES, ...SITE_RULES]
  const missing = rules.filter((r) => r.asks.test(question) && !commands.some(r.done)).flatMap((r) => r.tags(facts, question))
  return missing.length ? `${reply}\n${missing.join(' ')}` : reply
}

const MORE_THAN_SWITCH = /разбер|нарис|уров|дума|куда|анализ|сравн|прогноз|урок|вход|вой|покаж.{0,30}(?:где|что|как)|analy|draw|break ?down|compare|where|forecast|explain|levels/iu

/** Tags a hurried model wrote almost right: without DRAW, or with ":" where "@" belongs. */
export function mendTags(reply: string): string {
  return reply
    .replace(/\[(HORIZONTAL|ZONE|CIRCLE|PATH|FIGURE|TRIANGLE|CHANNEL|WEDGE|TREND|FIB|STRUCTURE|TRADE|LINE|ARROW|TEXT|DOODLE)(?=[:\]])/g, '[DRAW:$1')
    .replace(/(\[DRAW:(?:DOODLE:[a-z]+|TEXT)):(-?\d+):(\d[\d.]*)/gi, '$1:$2@$3')
}

/** True when the reply only switched the chart, and the person wanted something done on it too. */
export function needsFollowUp(reply: string, question: string): boolean {
  return parseCommands(reply).some((c) => MOVES(c.command)) && MORE_THAN_SWITCH.test(question)
}

/** Only the commands of a reply, without its drawings: its words and prices are about the chart that is leaving. */
export function onlySwitch(reply: string, words: string): string {
  const tags = (reply.match(/\[[A-Z]+:[^\]\n]*\]/g) ?? []).filter((t) => !/^\[(?:DRAW|SIGNAL|ALERT|NOTE):/.test(t))
  return [words, ...tags].join(' ')
}

/** The reply without another switch. */
export const dropSwitches = (reply: string): string => reply.replace(/\[(?:SYMBOL|TF):[^\]\n]*\]/g, '')
