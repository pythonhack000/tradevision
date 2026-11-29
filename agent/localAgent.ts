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
const NOTE_TRIGGER = /^(запиши|запомни|заметка|в журнал|journal|note)[\s:,-]*/i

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
  if (!text) return 'Что записать? Напиши «запиши» и сам текст, например: «запиши: жду ретест 94к, стоп 92к».'
  return `Записано в журнал по ${page.symbol} на цене ${formatPrice(page.price)}.\n\n[NOTE:${text}]`
}

function alertReply(lower: string, page: Page): string {
  const price = firstPrice(lower)
  if (!price) {
    const above = page.price * 1.03
    const below = page.price * 0.97
    return `Ставлю алерты на ±3% от цены:\n\n[ALERT:ABOVE:${above.toFixed(2)}]\n[ALERT:BELOW:${below.toFixed(2)}]`
  }
  const isAbove = /выше|above|пробь|пробит/.test(lower) || (!/ниже|below|упад/.test(lower) && price > page.price)
  return `Алерт ${isAbove ? 'выше' : 'ниже'} ${formatPrice(price)}. Сработает со звуком, пока сайт открыт.\n\n[ALERT:${isAbove ? 'ABOVE' : 'BELOW'}:${price}]`
}

/** Turns the briefing the user forwarded into a short to-do list. */
function briefingReply(original: string): string {
  const lines = original.split('\n')
  const todo: string[] = []
  if (lines.some((l) => l.startsWith('Алерт:'))) todo.push('Сработавшие алерты: открой эти графики и реши, уровень ещё в игре или пора его снять.')
  if (lines.some((l) => l.startsWith('Твой план:'))) todo.push('План в журнале: сверь с текущей ценой. Если цена прошла стоп, план мёртв, запиши новый.')
  if (lines.some((l) => l.startsWith('Уровни:'))) todo.push('Ближайшие уровни: поставь алерты, чтобы не сидеть у графика.')
  if (lines.some((l) => l.startsWith('Капитал:'))) todo.push('Капитал: если просел больше 3%, проверь, что тянет вниз, во вкладке «Капитал».')
  if (todo.length === 0) return 'За время отсутствия ничего важного. Можно спокойно разобрать график.'
  return `Что сделать сегодня:\n\n${todo.map((t, i) => `${i + 1}. ${t}`).join('\n')}\n\nДля живого разбора подключи провайдера ИИ в настройках.`
}

/**
 * Site actions the built-in analyzer can do without any API key.
 * Returns null when the message is not an action, so the regular local analysis answers instead.
 */
export function localAgentReply(original: string, system: string, page: Page): string | null {
  const lower = original.toLowerCase().trim()
  const has = (re: RegExp) => re.test(lower)

  if (lower.includes('пока меня не было')) return briefingReply(original)
  if (NOTE_TRIGGER.test(lower)) return noteReply(original, page)
  if (has(/алерт|оповест|уведоми|alert/) && !has(/убери|сними|удали|remove/)) return alertReply(lower, page)
  if (has(/алерт|alert/) && has(/все|all/)) return 'Снимаю все алерты по символу.\n\n[ALERT:REMOVE:ALL]'
  if (has(/алерт|alert/)) {
    const price = firstPrice(lower)
    return price ? `Снимаю алерт у ${formatPrice(price)}.\n\n[ALERT:REMOVE:${price}]` : 'Какой алерт снять? Назови цену или скажи «сними все алерты».'
  }
  if (has(/сотри|стереть|очисти график|clear/)) return 'Стираю свои рисунки.\n\n[CLEAR:AI]'

  const coin = Object.keys(COIN_WORDS).find((w) => new RegExp(`(^|[^a-zа-я])${w}`, 'i').test(lower))
  if (coin && has(/открой|переключ|покажи|open|switch|график/)) {
    const symbol = `${COIN_WORDS[coin]}USD`
    return symbol === page.symbol ? `Уже на ${symbol}.` : `Открываю ${symbol}.\n\n[SYMBOL:${symbol}]`
  }
  const tf = Object.keys(TIMEFRAMES).find((t) => new RegExp(`\\b${t}\\b`).test(lower))
  if (tf && has(/тайм|tf|переключ|поставь|покажи|^\d/)) return `Таймфрейм ${TIMEFRAMES[tf]}.\n\n[TF:${TIMEFRAMES[tf]}]`

  if (has(/капитал|портфел|сколько у меня|net worth/)) {
    const capital = promptSection(system, 'КАПИТАЛ')
    return capital && capital !== '(активов нет)'
      ? `Твой капитал по текущим ценам:\n\n${capital}`
      : 'В капитале пусто. Скажи, например, «добавь 0.5 btc», или заведи активы во вкладке «Капитал».'
  }
  const addCrypto = lower.match(/добавь\s+([\d.,]+)\s*([a-zа-я]+)/i)
  if (addCrypto && COIN_WORDS[addCrypto[2]]) {
    const qty = Number(addCrypto[1].replace(',', '.'))
    const sym = COIN_WORDS[addCrypto[2]]
    if (qty > 0) return `Добавляю в капитал ${qty} ${sym}.\n\n[ASSET:CRYPTO:${sym}:${qty}]`
  }
  if (has(/журнал|записи|что я писал/)) {
    const notes = promptSection(system, 'ПОСЛЕДНИЕ ЗАПИСИ ЖУРНАЛА')
    return notes && notes !== '(пусто)' ? `Последние записи:\n\n${notes}` : 'Журнал пуст. Скажи «запиши ...», и я внесу запись с ценой и временем.'
  }
  return null
}
