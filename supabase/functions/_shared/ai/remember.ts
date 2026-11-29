// The model saves memories by writing [REMEMBER:kind|text] in its reply; the server strips them.

export type MemoryKind = 'note' | 'fact' | 'conclusion' | 'lesson' | 'style' | 'knowledge'

/** Kinds the model may write. Notes come from the journal and knowledge from our cards. */
export type RememberKind = 'fact' | 'conclusion' | 'lesson' | 'style'
export type Remembered = { kind: RememberKind; text: string }

export const MEMORY_TEXT_MAX = 1000
export const REMEMBER_MAX_PER_REPLY = 3

const MODEL_KINDS: readonly RememberKind[] = ['fact', 'conclusion', 'lesson', 'style']
const TAG = /\[REMEMBER:\s*([a-z]+)\s*\|([^\]]*)\]/gi

function isRememberKind(kind: string): kind is RememberKind {
  return (MODEL_KINDS as readonly string[]).includes(kind)
}

function tidy(text: string): string {
  return text
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function extractRemember(reply: string): { text: string; remembered: Remembered[] } {
  const remembered: Remembered[] = []
  const stripped = reply.replace(TAG, (_tag, rawKind: string, rawText: string) => {
    const kind = rawKind.toLowerCase()
    const text = rawText.trim().slice(0, MEMORY_TEXT_MAX)
    if (isRememberKind(kind) && text && remembered.length < REMEMBER_MAX_PER_REPLY) {
      remembered.push({ kind, text })
    }
    return ''
  })
  return { text: tidy(stripped), remembered }
}
