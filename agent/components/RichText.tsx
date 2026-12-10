import { Fragment, type ReactNode } from 'react'

/**
 * Small, safe Markdown subset for AI replies: headings, bullet and numbered lists,
 * **bold** and `code`. Builds React nodes, never HTML strings.
 */

type Block =
  | { kind: 'heading'; text: string }
  | { kind: 'para'; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }

const BULLET = /^\s*[-*•]\s+(.*)$/
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/
const HEADING = /^\s*#{1,4}\s+(.*)$/

export function parseBlocks(text: string): Block[] {
  const blocks: Block[] = []
  let afterBlank = false
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd()
    if (!line.trim()) {
      afterBlank = true
      continue
    }
    const startsNew = afterBlank
    afterBlank = false
    const heading = line.match(HEADING)
    const bullet = line.match(BULLET)
    const numbered = line.match(NUMBERED)
    const last = blocks[blocks.length - 1]
    if (heading) blocks.push({ kind: 'heading', text: heading[1] })
    else if (bullet || numbered) {
      const ordered = !bullet
      const item = (bullet ?? numbered)![1]
      if (last?.kind === 'list' && last.ordered === ordered) last.items.push(item)
      else blocks.push({ kind: 'list', ordered, items: [item] })
    } else if (last?.kind === 'para' && !startsNew) last.text += `\n${line}`
    else blocks.push({ kind: 'para', text: line })
  }
  return blocks
}

const INLINE = /(\*\*[^*]+\*\*|`[^`]+`)/g

/** Splits plain text into words that rise in one by one; keys are positions, so a shown word never repeats its entrance. */
function words(text: string): ReactNode[] {
  return text.split(/(\s+)/).map((w, i) => (/^\s*$/.test(w) ? <Fragment key={i}>{w}</Fragment> : <span key={i} className="tb-word">{w}</span>))
}

function inline(text: string, isRevealing: boolean): ReactNode[] {
  return text.split(INLINE).filter(Boolean).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={i} className="font-semibold text-white">{isRevealing ? words(part.slice(2, -2)) : part.slice(2, -2)}</strong>
    if (part.startsWith('`') && part.endsWith('`')) return <code key={i} className="rounded bg-white/[0.07] px-1 text-[12px]">{part.slice(1, -1)}</code>
    return <Fragment key={i}>{isRevealing ? words(part) : part}</Fragment>
  })
}

export function RichText({ text, isRevealing = false }: { text: string; isRevealing?: boolean }) {
  return (
    <div className="space-y-2.5 tabular-nums">
      {parseBlocks(text).map((b, i) => {
        if (b.kind === 'heading') return <h4 key={i} className="pt-1 text-[13px] font-semibold text-white">{inline(b.text, isRevealing)}</h4>
        if (b.kind === 'para') return <p key={i} className="whitespace-pre-wrap">{inline(b.text, isRevealing)}</p>
        const List = b.ordered ? 'ol' : 'ul'
        return (
          <List key={i} className={`space-y-1 pl-5 ${b.ordered ? 'list-decimal' : 'list-disc'} marker:text-white/30`}>
            {b.items.map((item, j) => <li key={j}>{inline(item, isRevealing)}</li>)}
          </List>
        )
      })}
    </div>
  )
}
