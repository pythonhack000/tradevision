// The language and manners a person picked on the site, carried here by the Telegram link. Pure.

export type Lang = 'ru' | 'en'
export type Voice = 'savage' | 'clean'
export type Speech = { lang: Lang; voice: Voice }

export const DEFAULT_SPEECH: Speech = { lang: 'ru', voice: 'savage' }

/** Reads the two tv.devices columns; anything unexpected falls back to the default. */
export function speechOf(row: { lang?: unknown; voice?: unknown }): Speech {
  return { lang: row.lang === 'en' ? 'en' : 'ru', voice: row.voice === 'clean' ? 'clean' : 'savage' }
}

const START = /^\/start(?:\s+([A-Za-z0-9]{6,32})(?:_(ru|en)_(savage|clean))?)?$/

/** "/start CODE_en_clean" from the site's link. Null when the text is not a /start. */
export function parseStart(text: string): { code: string | null; speech: Speech } | null {
  const match = START.exec(text)
  return match ? { code: match[1] ?? null, speech: speechOf({ lang: match[2], voice: match[3] }) } : null
}

/** Extra system rules for Lilith's comments; the Russian swearing default is already her persona. */
export function speechRules(s: Speech): string {
  const rules = [
    s.lang === 'en' ? 'Write the answer in English only.' : '',
    s.lang === 'en' && s.voice === 'savage' ? 'Swear heavily and with humour (fuck, shit, ass, bullshit), roasting the trade and never who the person is: no slurs.' : '',
    s.voice === 'clean' ? 'Без мата и грубых слов: человек включил режим без мата. No swear words at all.' : '',
  ].filter(Boolean).join(' ')
  return rules && `ЯЗЫК И МАНЕРА (важнее любых других указаний): ${rules}`
}

export function fmt(n: number, lang: Lang): string {
  return n.toLocaleString(lang === 'en' ? 'en-US' : 'ru-RU', { maximumFractionDigits: n >= 1000 ? 0 : n >= 1 ? 2 : 6 })
}
