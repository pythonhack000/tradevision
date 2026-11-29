import { describe, expect, it } from 'vitest'
import { MAX_TRACK_BYTES, pickSource, trackProblem } from './ownTracks'

describe('own radio tracks', () => {
  it('plays the visitor track first, then the deployed file, then the built-in loop', () => {
    expect(pickSource(true, true)).toBe('own')
    expect(pickSource(false, true)).toBe('file')
    expect(pickSource(false, false)).toBe('synth')
  })

  it('accepts audio and refuses other files or huge ones', () => {
    expect(trackProblem({ type: 'audio/mpeg', size: 5_000_000 })).toBeNull()
    expect(trackProblem({ type: 'image/png', size: 10 })).toBe('Это не аудиофайл')
    expect(trackProblem({ type: 'audio/mpeg', size: MAX_TRACK_BYTES + 1 })).toBe('Файл больше 40 МБ')
  })
})
