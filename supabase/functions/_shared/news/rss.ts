// Headlines from RSS 2.0 and Atom feeds (news sites, Reddit). Pure: only titles, links and dates are
// kept; article text is never stored or shown.

export type Headline = { title: string; link: string; source: string; at: number }

const ITEM = /<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi
const TITLE_MAX = 240
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

function decode(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&([a-z]+);/gi, (m, name: string) => ENTITIES[name.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ')
    .trim()
}

function tag(block: string, name: string): string | null {
  const m = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'i').exec(block)
  return m ? decode(m[1]) : null
}

function link(block: string): string | null {
  const text = tag(block, 'link')
  if (text) return text
  const href = /<link\b[^>]*href="([^"]+)"/i.exec(block)
  return href ? decode(href[1]) : null
}

export function parseFeed(xml: string, source: string): Headline[] {
  const out: Headline[] = []
  for (const m of xml.matchAll(ITEM)) {
    const block = m[2]
    const title = tag(block, 'title')
    const url = link(block)
    const date = tag(block, 'pubDate') ?? tag(block, 'published') ?? tag(block, 'updated') ?? tag(block, 'dc:date')
    const at = date ? Date.parse(date) : Number.NaN
    if (!title || !url || !/^https:\/\//.test(url) || !Number.isFinite(at)) continue
    out.push({ title: title.slice(0, TITLE_MAX), link: url, source, at })
  }
  return out
}

/** Newest first, one copy of each story (same title from two feeds), at most `limit`. */
export function mergeHeadlines(lists: readonly Headline[][], limit: number): Headline[] {
  const seen = new Set<string>()
  return lists.flat()
    .sort((a, b) => b.at - a.at)
    .filter((h) => {
      const key = h.title.toLowerCase().replace(/[^a-zа-я0-9]+/gi, '')
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, limit)
}
