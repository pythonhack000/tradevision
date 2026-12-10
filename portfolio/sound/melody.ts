/** The site is tuned like one instrument: every click plays the next note of these chords. */
export const CHORDS: readonly (readonly number[])[] = [
  [62, 66, 69, 73, 76], // Dmaj9
  [59, 62, 66, 69, 74], // Bm7
  [59, 62, 67, 69, 74], // Gadd9
  [57, 61, 64, 69, 71], // Aadd9
]
const PATTERN = [0, 2, 1, 3, 2, 4, 3, 1] as const
/** After this much silence the tune starts over. */
export const PHRASE_GAP_S = 6
/** D major pentatonic over two and a half octaves, for playing a value as a pitch. */
const SCALE = [62, 64, 66, 69, 71, 74, 76, 78, 81, 83, 86, 88, 90] as const

export type Phrase = { step: number; at: number }
export const START: Phrase = { step: -1, at: -Infinity }

export function advance(phrase: Phrase, now: number): Phrase {
  return { step: now - phrase.at > PHRASE_GAP_S ? 0 : phrase.step + 1, at: now }
}

export function chordAt(step: number): readonly number[] {
  return CHORDS[Math.floor(Math.max(0, step) / PATTERN.length) % CHORDS.length]
}

export function noteAt(step: number): number {
  return chordAt(step)[PATTERN[Math.max(0, step) % PATTERN.length]]
}

/** A 0..1 value as a note: low is low, high is high. */
export function pitchFor(share: number): number {
  const s = Math.min(1, Math.max(0, share))
  return SCALE[Math.round(s * (SCALE.length - 1))]
}

export const midiToHz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12)
