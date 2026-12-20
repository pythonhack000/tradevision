// Turns what a person has (a Telegram Desktop export, or pasted messages) into dated posts. All of it
// happens in the browser: the chat is never uploaded.
import { claimedRate, parseSignal, type Signal } from './parse'

export type Post = { id: number | null; /** Unix seconds, null when the paste carries no date. */ at: number | null; editedAt: number | null; text: string }
export type Call = Signal & { id: number | null; at: number | null; editedAt: number | null; text: string }

export type Channel = {
  name: string | null
  posts: number
  calls: Call[]
  claimed: number | null
  /** Posts missing from the numbering between the first and the last one; null when ids prove nothing. */
  missing: number | null
  /** Every number that is still there, service lines included. */
  ids: ReadonlySet<number>
}

/** Only these number their posts one by one. In private and small group chats ids are shared with other chats. */
const NUMBERED_CHATS = /channel|supergroup/
/** Telegram Desktop copies messages as "Name, [20.12.2026 14:03]", older versions as "[12/20/2026 2:03 PM] Name:". */
const COPY_HEADER = /^(?:.{0,80}, )?\[(\d{1,2})([./])(\d{1,2})[./](\d{2,4}),? (\d{1,2}):(\d{2})(?::\d{2})?(?: ?([AP]M))?\].*$/gim

type ExportedMessage = { id?: unknown; type?: unknown; date_unixtime?: unknown; date?: unknown; edited_unixtime?: unknown; text?: unknown }

function plainText(text: unknown): string {
  if (typeof text === 'string') return text
  if (!Array.isArray(text)) return ''
  return text.map((part) => (typeof part === 'string' ? part : typeof part?.text === 'string' ? part.text : '')).join('')
}

const toSeconds = (unix: unknown, iso?: unknown): number | null => {
  const value = Number(unix)
  if (value > 0) return value
  const parsed = typeof iso === 'string' ? Date.parse(iso) / 1000 : NaN
  return Number.isFinite(parsed) ? parsed : null
}

function missingIds(ids: readonly number[]): number {
  if (ids.length < 2) return 0
  const unique = new Set(ids)
  return Math.max(...unique) - Math.min(...unique) + 1 - unique.size
}

function toChannel(name: string | null, posts: readonly Post[], missing: number | null, ids: readonly number[] = []): Channel {
  const calls = posts.flatMap((p) => {
    const signal = parseSignal(p.text)
    return signal ? [{ ...signal, ...p }] : []
  })
  return { name, posts: posts.length, calls, claimed: claimedRate(posts.map((p) => p.text)), missing, ids: new Set(ids) }
}

/** Telegram Desktop's result.json. Throws when the file is something else. */
export function readExport(json: string): Channel {
  const file = JSON.parse(json) as { name?: unknown; type?: unknown; messages?: unknown }
  if (!Array.isArray(file?.messages)) throw new Error('Not a Telegram chat export')
  const messages = file.messages as ExportedMessage[]
  const posts = messages.filter((m) => m.type === 'message').map((m) => ({
    id: Number(m.id) || null, at: toSeconds(m.date_unixtime, m.date), editedAt: toSeconds(m.edited_unixtime), text: plainText(m.text),
  }))
  // Service lines (pins, photo changes) take numbers too, so they count as present.
  const ids = messages.map((m) => Number(m.id)).filter((id) => Number.isInteger(id) && id > 0)
  const isNumbered = typeof file.type === 'string' && NUMBERED_CHATS.test(file.type)
  return toChannel(typeof file.name === 'string' ? file.name : null, posts, isNumbered ? missingIds(ids) : null, ids)
}

function headerTime(m: RegExpMatchArray): number {
  const [, first, separator, second, year, hour, minute, half] = m
  const [day, month] = separator === '.' ? [first, second] : [second, first]
  const hours = half ? (Number(hour) % 12) + (half.toUpperCase() === 'PM' ? 12 : 0) : Number(hour)
  return new Date(Number(year) < 100 ? 2000 + Number(year) : Number(year), Number(month) - 1, Number(day), hours, Number(minute)).getTime() / 1000
}

/** Messages copied out of Telegram, or a single call typed by hand. */
export function readPaste(text: string): Channel {
  const headers = [...text.matchAll(COPY_HEADER)]
  if (!headers.length) return toChannel(null, [{ id: null, at: null, editedAt: null, text }], null)
  const posts = headers.map((m, i) => ({
    id: null, at: headerTime(m), editedAt: null, text: text.slice(m.index + m[0].length, headers[i + 1]?.index ?? text.length).trim(),
  }))
  return toChannel(null, posts, null)
}

export const readAnything = (text: string): Channel => (/^\s*\{/.test(text) ? readExport(text) : readPaste(text))
