import { tr } from '../utils/i18n'
import { formatPrice } from './format'

/** Words for coins the built-in analyzer recognises, Russian and English. */
const COIN_WORDS: Record<string, string> = {
  btc: 'BTC', биток: 'BTC', биткоин: 'BTC', bitcoin: 'BTC',
  eth: 'ETH', эфир: 'ETH', ethereum: 'ETH',
  sol: 'SOL', солана: 'SOL', solana: 'SOL',
  xrp: 'XRP', bnb: 'BNB', ada: 'ADA', doge: 'DOGE', доге: 'DOGE',
  avax: 'AVAX', dot: 'DOT', link: 'LINK', ton: 'TON',
}

const TIMEFRAMES: Record<string, string> = { '1m': '1m', '5m': '5m', '15m': '15m', '1h': '1H', '4h': '4H', '1d': '1D' }
const NOTE_TRIGGER = /^(запиши|запомни|заметка|в журнал|journal|note|write down)[\s:,-]*/i

type Page = { symbol: string; price: number }

/** Pulls one "TITLE:\n...body" section out of the agent prompt. */
function promptSection(system: string, title: string): string | null {
  const start = system.indexOf(`${title}:\n`)
  if (start < 0) return null
  const body = system.slice(start + title.length + 2)
  const end = body.indexOf('\n\n')
  return (end < 0 ? body : body.slice(0, end)).trim()
}

/** First price-like number in the text: "100к", "95 000", "0.45". */
export function firstPrice(text: string): number | null {
  const match = text.match(/(\d[\d\s.,]*)\s*(к|k|тыс)?(?![\w])/i)
  if (!match) return null
  const n = Number(match[1].replace(/\s/g, '').replace(/,(?=\d{3}\b)/g, '').replace(',', '.'))
  if (!Number.isFinite(n) || n <= 0) return null
  return match[2] ? n * 1000 : n
}

function noteReply(original: string, page: Page): string {
  const text = original.replace(NOTE_TRIGGER, '').replace(/[[\]]/g, '').trim()
  if (!text) return tr('Что записать? Напиши «запиши» и сам текст, например: «запиши: жду ретест 94к, стоп 92к».')
  return tr('Записано в журнал по {0} на цене {1}.\n\n[NOTE:{2}]', page.symbol, formatPrice(page.price), text)
}

function alertReply(lower: string, page: Page): string {
  const price = firstPrice(lower)
  if (!price) {
    const above = page.price * 1.03
    const below = page.price * 0.97
    return tr('Ставлю алерты на ±3% от цены:\n\n[ALERT:ABOVE:{0}]\n[ALERT:BELOW:{1}]', above.toFixed(2), below.toFixed(2))
  }
  const isAbove = /выше|above|пробь|пробит/.test(lower) || (!/ниже|below|упад/.test(lower) && price > page.price)
  return tr('Алерт {0} {1}. Сработает со звуком, пока сайт открыт.\n\n[ALERT:{2}:{3}]', isAbove ? tr('выше') : tr('ниже'), formatPrice(price), isAbove ? 'ABOVE' : 'BELOW', price)
}

/** Turns the briefing the user forwarded into a short to-do list. */
function briefingReply(original: string): string {
  const lines = original.split('\n')
  const todo: string[] = []
  if (lines.some((l) => l.startsWith(tr('Алерт:')))) todo.push(tr('Сработавшие алерты: открой эти графики и реши, уровень ещё в игре или пора его снять.'))
  if (lines.some((l) => l.startsWith(tr('Твой план:')))) todo.push(tr('План в журнале: сверь с текущей ценой. Если цена прошла стоп, план мёртв, запиши новый.'))
  if (lines.some((l) => l.startsWith(tr('Уровни:')))) todo.push(tr('Ближайшие уровни: поставь алерты, чтобы не сидеть у графика.'))
  if (lines.some((l) => l.startsWith(tr('Капитал:')))) todo.push(tr('Капитал: если просел больше 3%, проверь, что тянет вниз, во вкладке «Капитал».'))
  if (todo.length === 0) return tr('За время отсутствия ничего важного. Можно спокойно разобрать график.')
  return tr('Что сделать сегодня:\n\n{0}\n\nДля живого разбора подключи провайдера ИИ в настройках.', todo.map((t, i) => `${i + 1}. ${t}`).join('\n'))
}

/**
 * Site actions the built-in analyzer can do without any API key.
 * Returns null when the message is not an action, so the regular local analysis answers instead.
 */
export function localAgentReply(original: string, system: string, page: Page): string | null {
  const lower = original.toLowerCase().trim()
  const has = (re: RegExp) => re.test(lower)

  if (lower.includes(tr('пока меня не было'))) return briefingReply(original)
  if (NOTE_TRIGGER.test(lower)) return noteReply(original, page)
  if (has(/алерт|оповест|уведоми|alert/) && !has(/убери|сними|удали|remove/)) return alertReply(lower, page)
  if (has(/алерт|alert/) && has(/все|all/)) return tr('Снимаю все алерты по символу.\n\n[ALERT:REMOVE:ALL]')
  if (has(/алерт|alert/)) {
    const price = firstPrice(lower)
    return price ? tr('Снимаю алерт у {0}.\n\n[ALERT:REMOVE:{1}]', formatPrice(price), price) : tr('Какой алерт снять? Назови цену или скажи «сними все алерты».')
  }
  if (has(/сотри|стереть|очисти график|clear/)) return tr('Стираю свои рисунки.\n\n[CLEAR:AI]')

  const coin = Object.keys(COIN_WORDS).find((w) => new RegExp(`(^|[^a-zа-я])${w}`, 'i').test(lower))
  if (coin && has(/открой|переключ|покажи|open|switch|show|график|chart/)) {
    const symbol = `${COIN_WORDS[coin]}USD`
    return symbol === page.symbol ? tr('Уже на {0}.', symbol) : tr('Открываю {0}.\n\n[SYMBOL:{1}]', symbol, symbol)
  }
  const tf = Object.keys(TIMEFRAMES).find((t) => new RegExp(`\\b${t}\\b`).test(lower))
  if (tf && has(/тайм|tf|переключ|поставь|покажи|timeframe|switch|show|^\d/)) return tr('Таймфрейм {0}.\n\n[TF:{1}]', TIMEFRAMES[tf], TIMEFRAMES[tf])

  if (has(/капитал|портфел|сколько у меня|net worth|capital|portfolio/)) {
    const capital = promptSection(system, 'КАПИТАЛ')
    return capital && capital !== '(активов нет)'
      ? tr('Твой капитал по текущим ценам:\n\n{0}', capital)
      : tr('В капитале пусто. Скажи, например, «добавь 0.5 btc», или заведи активы во вкладке «Капитал».')
  }
  const addCrypto = lower.match(/(?:добавь|add)\s+([\d.,]+)\s*([a-zа-я]+)/i)
  if (addCrypto && COIN_WORDS[addCrypto[2]]) {
    const qty = Number(addCrypto[1].replace(',', '.'))
    const sym = COIN_WORDS[addCrypto[2]]
    if (qty > 0) return tr('Добавляю в капитал {0} {1}.\n\n[ASSET:CRYPTO:{2}:{3}]', qty, sym, sym, qty)
  }
  if (has(/журнал|записи|что я писал|journal|notes/)) {
    const notes = promptSection(system, 'ПОСЛЕДНИЕ ЗАПИСИ ЖУРНАЛА')
    return notes && notes !== tr('(пусто)') ? tr('Последние записи:\n\n{0}', notes) : tr('Журнал пуст. Скажи «запиши ...», и я внесу запись с ценой и временем.')
  }
  return null
}
