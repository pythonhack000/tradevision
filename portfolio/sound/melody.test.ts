import { advance, chordAt, CHORDS, midiToHz, noteAt, PHRASE_GAP_S, pitchFor, START } from './melody'

describe('melody', () => {
  it('starts at the first note and walks on with each click', () => {
    const first = advance(START, 1)
    expect(first.step).toBe(0)
    expect(advance(first, 2).step).toBe(1)
  })
  it('starts over after a long silence', () => {
    expect(advance({ step: 9, at: 0 }, PHRASE_GAP_S + 1).step).toBe(0)
  })
  it('moves to the next chord after eight notes and wraps', () => {
    expect(chordAt(8)).toBe(CHORDS[1])
    expect(chordAt(32)).toBe(CHORDS[0])
  })
  it('only plays notes of the current chord', () => {
    for (let i = 0; i < 64; i += 1) expect(chordAt(i)).toContain(noteAt(i))
  })
  it('maps a value to a higher note as it grows', () => {
    expect(pitchFor(0)).toBeLessThan(pitchFor(0.5))
    expect(pitchFor(2)).toBe(pitchFor(1))
  })
  it('tunes A4 to 440', () => expect(midiToHz(69)).toBe(440))
})
