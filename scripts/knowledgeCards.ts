// Knowledge cards: "## <id> | <title>" followed by the body, one idea per card.

export type Card = { id: string; text: string }

const CARD_ID = /^[a-z0-9-]{3,60}$/
const CARD_TEXT_MAX = 1000
const HEADING = /^## (.+?)\s*\|\s*(.+)$/

export function parseCards(file: string, markdown: string): Card[] {
  const cards: Card[] = []
  let current: { id: string; title: string; body: string[] } | null = null

  const finish = () => {
    if (!current) return
    const body = current.body.join('\n').trim()
    if (!body) throw new Error(`${file}: card "${current.id}" has an empty body`)
    const text = `${current.title}. ${body}`
    if (text.length > CARD_TEXT_MAX) throw new Error(`${file}: card "${current.id}" is ${text.length} chars, max ${CARD_TEXT_MAX}`)
    cards.push({ id: current.id, text })
  }

  for (const line of markdown.split('\n')) {
    if (line.startsWith('## ')) {
      finish()
      const match = HEADING.exec(line)
      const id = match?.[1].trim() ?? ''
      if (!match || !CARD_ID.test(id)) throw new Error(`${file}: bad card heading "${line}"`)
      current = { id, title: match[2].trim(), body: [] }
    } else if (current) {
      current.body.push(line)
    }
  }
  finish()
  return cards
}

export function collectCards(files: readonly (readonly [string, string])[]): Card[] {
  const seen = new Set<string>()
  const all: Card[] = []
  for (const [file, markdown] of files) {
    for (const card of parseCards(file, markdown)) {
      if (seen.has(card.id)) throw new Error(`${file}: duplicate card id "${card.id}"`)
      seen.add(card.id)
      all.push(card)
    }
  }
  return all
}
