import { describe, expect, it } from 'vitest'
import { barEvents, midiToHz, SYNTH_STATIONS } from './synthRadio'

describe('synth radio', () => {
  it('has a built-in station for every radio station', () => {
    expect(SYNTH_STATIONS).toHaveLength(4)
  })

  it('keeps every event of a bar inside that bar', () => {
    for (const station of SYNTH_STATIONS) {
      const barLength = (60 / station.bpm) * 4
      for (const e of barEvents(station, 3)) expect(e.at).toBeLessThan(barLength)
    }
  })

  it('cycles through the chords bar by bar', () => {
    const station = SYNTH_STATIONS[0]
    const chordOf = (bar: number) => barEvents(station, bar).find((e) => e.kind === 'chord')
    expect(chordOf(0)).toEqual(chordOf(station.chords.length))
    expect(chordOf(0)).not.toEqual(chordOf(1))
  })

  it('plays no drums on the ambient station', () => {
    expect(barEvents(SYNTH_STATIONS[3], 0).some((e) => e.kind === 'kick' || e.kind === 'hat')).toBe(false)
  })

  it('tunes A4 to 440 Hz', () => {
    expect(midiToHz(69)).toBe(440)
  })
})
