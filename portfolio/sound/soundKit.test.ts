import { createSoundKit } from './soundKit'

function fakeContextFactory() {
  const created: string[] = []
  const node = () => ({
    connect: () => node(),
    disconnect: () => {},
    start: () => {},
    stop: () => {},
    frequency: { value: 0, setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {}, linearRampToValueAtTime: () => {} },
    gain: { value: 0, setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {}, linearRampToValueAtTime: () => {} },
    Q: { value: 0 },
    type: '',
    buffer: null as unknown,
  })
  const ctx = {
    currentTime: 0,
    sampleRate: 44100,
    state: 'running',
    destination: {},
    resume: async () => {},
    createGain: () => { created.push('gain'); return node() },
    createOscillator: () => { created.push('osc'); return node() },
    createBiquadFilter: () => { created.push('filter'); return node() },
    createBufferSource: () => { created.push('source'); return node() },
    createBuffer: (_c: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
  }
  return { factory: () => ctx as unknown as AudioContext, created }
}

describe('soundKit', () => {
  it('does nothing and throws nothing before unlock()', () => {
    const { factory, created } = fakeContextFactory()
    const kit = createSoundKit(factory)
    expect(() => kit.play('click')).not.toThrow()
    expect(created.filter((c) => c !== 'gain')).toHaveLength(0)
  })

  it('setMuted(true) prevents node creation after unlock', () => {
    const { factory, created } = fakeContextFactory()
    const kit = createSoundKit(factory)
    kit.unlock()
    const before = created.length
    kit.setMuted(true)
    kit.play('cash')
    expect(created.length).toBe(before)
  })

  it('creates nodes when unlocked and not muted', () => {
    const { factory, created } = fakeContextFactory()
    const kit = createSoundKit(factory)
    kit.unlock()
    const before = created.length
    kit.play('stinger')
    expect(created.length).toBeGreaterThan(before)
  })
})

describe('custom sound files', () => {
  it('plays a loaded custom buffer instead of the synthesized voice', () => {
    const { factory, created } = fakeContextFactory()
    const kit = createSoundKit(factory)
    kit.unlock()
    kit.setCustomBuffer('cash', {} as AudioBuffer)
    const before = created.length
    kit.play('cash')
    const made = created.slice(before)
    expect(made).toContain('source')
    expect(made).not.toContain('osc')
  })
})
