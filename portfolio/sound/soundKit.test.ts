import { createSoundKit } from './soundKit'
import { SFX_EVENTS } from './sfx'

function fakeContext() {
  const created: string[] = []
  const param = () => ({ value: 0, setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} })
  const node = (kind: string) => {
    created.push(kind)
    return { connect: () => {}, start: () => {}, stop: () => {}, frequency: param(), gain: param(), Q: param(), type: '', buffer: null }
  }
  const ctx = {
    currentTime: 1, sampleRate: 1000, state: 'running', destination: {}, resume: async () => {},
    createGain: () => node('gain'), createOscillator: () => node('osc'), createBiquadFilter: () => node('filter'),
    createBufferSource: () => node('source'), createConvolver: () => node('room'), createDynamicsCompressor: () => node('limiter'),
    createBuffer: (_c: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
  }
  return { factory: () => ctx as unknown as AudioContext, created }
}

describe('soundKit', () => {
  it('stays silent and does not throw before unlock', () => {
    const { factory, created } = fakeContext()
    createSoundKit(factory).play('select')
    expect(created).toHaveLength(0)
  })

  it.each(SFX_EVENTS)('has a voice for %s', (event) => {
    const { factory, created } = fakeContext()
    const kit = createSoundKit(factory)
    kit.unlock()
    const before = created.length
    kit.play(event)
    expect(created.length).toBeGreaterThan(before)
  })

  it('survives a browser without audio', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const kit = createSoundKit(() => { throw new Error('no audio') })
    kit.unlock()
    expect(() => kit.play('alert')).not.toThrow()
    warn.mockRestore()
  })
})
