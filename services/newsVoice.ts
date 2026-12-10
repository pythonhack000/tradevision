// The server writes Lilith's read of the news once, in Russian and with swearing. People who picked
// English or the mode without profanity get it rewritten by the site AI, cached until the read changes.
import { LANG, VOICE } from '../utils/i18n'
import { callCloud } from './cloudAI'
import type { CryptoNews } from './news'

type Mood = NonNullable<CryptoNews['mood']>

const CACHE_KEY = 'tb.newsVoice'

/** False when the server's own text is already what the person asked for. */
export const needsRewrite = LANG !== 'ru' || VOICE !== 'savage'

export function rewritePrompt(mood: Mood): string {
  const source = { summary: mood.summary, coins: Object.fromEntries(mood.coins.map((c) => [c.symbol, c.why])) }
  return `Rewrite the text values of this JSON in ${LANG === 'en' ? 'English' : 'Russian'}, keeping the meaning and the keys. Answer with the JSON only, nothing around it.\n${JSON.stringify(source)}`
}

/** Applies the model's JSON to the mood; null when the answer is not usable. */
export function parseRewrite(text: string, mood: Mood): Mood | null {
  try {
    const raw = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) as { summary?: unknown; coins?: Record<string, unknown> }
    if (typeof raw.summary !== 'string' || !raw.summary.trim()) return null
    const coins = mood.coins.map((c) => {
      const why = raw.coins?.[c.symbol]
      return { ...c, why: typeof why === 'string' ? why : '' }
    })
    return { ...mood, summary: raw.summary, coins }
  } catch {
    return null
  }
}

function readCache(key: string): Mood | null {
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as { key: string; mood: Mood } | null
    return saved?.key === key ? saved.mood : null
  } catch {
    return null
  }
}

/** The mood in the person's language and manners, or null when it could not be rewritten. */
export async function moodInVoice(mood: Mood): Promise<Mood | null> {
  if (!needsRewrite) return mood
  const prompt = rewritePrompt(mood)
  const key = `${LANG}|${VOICE}|${prompt}`
  const cached = readCache(key)
  if (cached) return cached
  const answer = await callCloud([{ role: 'user', content: prompt }], '', null)
  const rewritten = answer && parseRewrite(answer.text, mood)
  if (!rewritten) return null
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ key, mood: rewritten }))
  } catch (error) {
    console.warn('News rewrite not cached', error)
  }
  return rewritten
}
