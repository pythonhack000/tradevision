// Models like to decorate answers with emoji; the site's voice has none. Keycap digits become plain
// numbers ("5" + U+FE0F + U+20E3 -> "5."), every other emoji is dropped.

const KEYCAP = /([0-9#*])️?⃣/g
const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}️‍]/gu

export function stripEmoji(text: string): string {
  return text
    .replace(KEYCAP, '$1.')
    .replace(EMOJI, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/^[ \t]+/gm, '')
}
