export type SoundName = 'click' | 'unlock' | 'chalk' | 'cash' | 'stinger' | 'heatUp'

export type PlayOptions = { duration?: number }

export type SoundKit = {
  unlock: () => void
  play: (name: SoundName, options?: PlayOptions) => void
  setMuted: (muted: boolean) => void
  setVolume: (volume: number) => void
  isMuted: () => boolean
  /** Use a user-supplied audio buffer for this sound instead of the synthesized voice. */
  setCustomBuffer: (name: SoundName, buffer: AudioBuffer) => void
  context: () => AudioContext | null
}

const DEFAULT_VOLUME = 0.6
const NOISE_SECONDS = 2

type Voice = (ctx: AudioContext, out: AudioNode, noise: AudioBuffer, options: PlayOptions) => void

function envelope(ctx: AudioContext, out: AudioNode, peak: number, attack: number, release: number, at = ctx.currentTime) {
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(peak, at + attack)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + release)
  gain.connect(out)
  return gain
}

function noiseBurst(ctx: AudioContext, noise: AudioBuffer, dest: AudioNode, at: number, length: number) {
  const src = ctx.createBufferSource()
  src.buffer = noise
  src.connect(dest)
  src.start(at, Math.random() * (NOISE_SECONDS - length - 0.01))
  src.stop(at + length)
}

function tone(ctx: AudioContext, dest: AudioNode, type: OscillatorType, freq: number, at: number, length: number) {
  const osc = ctx.createOscillator()
  osc.type = type
  osc.frequency.setValueAtTime(freq, at)
  osc.connect(dest)
  osc.start(at)
  osc.stop(at + length)
  return osc
}

function bandpass(ctx: AudioContext, dest: AudioNode, freq: number, q: number) {
  const f = ctx.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.value = freq
  f.Q.value = q
  f.connect(dest)
  return f
}

const click: Voice = (ctx, out, noise) => {
  const t = ctx.currentTime
  const env = envelope(ctx, out, 0.5, 0.002, 0.05, t)
  noiseBurst(ctx, noise, bandpass(ctx, env, 3000, 4), t, 0.06)
  tone(ctx, envelope(ctx, out, 0.15, 0.001, 0.04, t), 'square', 1800, t, 0.05)
}

const unlock: Voice = (ctx, out, noise) => {
  const t = ctx.currentTime
  ;[0, 0.11].forEach((offset) => {
    const thump = envelope(ctx, out, 0.7, 0.004, 0.18, t + offset)
    const osc = tone(ctx, thump, 'sine', 120, t + offset, 0.22)
    osc.frequency.exponentialRampToValueAtTime(48, t + offset + 0.2)
    noiseBurst(ctx, noise, bandpass(ctx, envelope(ctx, out, 0.25, 0.002, 0.08, t + offset), 900, 1), t + offset, 0.1)
  })
  const ping = envelope(ctx, out, 0.18, 0.003, 0.9, t + 0.24)
  tone(ctx, ping, 'triangle', 2093, t + 0.24, 1)
  tone(ctx, ping, 'sine', 3136, t + 0.24, 1)
}

const chalk: Voice = (ctx, out, noise, { duration = 0.5 }) => {
  const t = ctx.currentTime
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, t)
  const steps = Math.max(4, Math.round(duration / 0.035))
  for (let i = 0; i < steps; i += 1) {
    const at = t + (i / steps) * duration
    gain.gain.linearRampToValueAtTime(0.05 + Math.random() * 0.16, at)
  }
  gain.gain.linearRampToValueAtTime(0.0001, t + duration + 0.05)
  gain.connect(out)
  const hp = ctx.createBiquadFilter()
  hp.type = 'highpass'
  hp.frequency.value = 2400
  hp.connect(bandpass(ctx, gain, 5200, 0.8))
  noiseBurst(ctx, noise, hp, t, Math.min(duration + 0.05, NOISE_SECONDS - 0.1))
}

const cash: Voice = (ctx, out, noise) => {
  const t = ctx.currentTime
  noiseBurst(ctx, noise, bandpass(ctx, envelope(ctx, out, 0.35, 0.002, 0.07, t), 1500, 2), t, 0.08)
  ;[
    [1568, t + 0.06],
    [2349, t + 0.14],
  ].forEach(([freq, at]) => {
    const bell = envelope(ctx, out, 0.3, 0.003, 1.1, at)
    tone(ctx, bell, 'sine', freq, at, 1.2)
    tone(ctx, envelope(ctx, out, 0.08, 0.003, 0.6, at), 'triangle', freq * 2.76, at, 0.7)
  })
  noiseBurst(ctx, noise, bandpass(ctx, envelope(ctx, out, 0.18, 0.01, 0.5, t + 0.14), 7000, 3), t + 0.14, 0.5)
}

/** Original four-chord swell, I - bVII - IV - I in D. */
const STINGER_CHORDS: readonly (readonly number[])[] = [
  [146.83, 185.0, 220.0, 293.66],
  [130.81, 164.81, 196.0, 261.63],
  [196.0, 246.94, 293.66, 392.0],
  [146.83, 220.0, 293.66, 369.99, 440.0],
]
const STINGER_STEP = 0.32

const stinger: Voice = (ctx, out) => {
  const t = ctx.currentTime
  funkBed(ctx, out, t)
  STINGER_CHORDS.forEach((chord, index) => {
    const at = t + index * STINGER_STEP
    const isLast = index === STINGER_CHORDS.length - 1
    const length = isLast ? 1.6 : STINGER_STEP * 0.95
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(600, at)
    lp.frequency.exponentialRampToValueAtTime(isLast ? 3200 : 2200, at + 0.12)
    lp.connect(envelope(ctx, out, isLast ? 0.22 : 0.16, 0.04, length, at))
    chord.forEach((freq) => {
      tone(ctx, lp, 'sawtooth', freq, at, length + 0.1)
      tone(ctx, lp, 'sawtooth', freq * 1.004, at, length + 0.1)
    })
  })
}

/** Kick plus a short syncopated bass line under the stinger, for a West Coast funk feel. */
const BASS_LINE: readonly [number, number][] = [
  [73.42, 0],
  [73.42, 0.16],
  [65.41, 0.32],
  [98.0, 0.64],
  [73.42, 0.96],
]

function funkBed(ctx: AudioContext, out: AudioNode, t: number) {
  ;[0, 0.32, 0.64, 0.96].forEach((at) => {
    const kick = envelope(ctx, out, 0.8, 0.003, 0.22, t + at)
    const osc = tone(ctx, kick, 'sine', 140, t + at, 0.25)
    osc.frequency.exponentialRampToValueAtTime(42, t + at + 0.18)
  })
  BASS_LINE.forEach(([freq, at]) => {
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 420
    lp.connect(envelope(ctx, out, 0.35, 0.005, 0.14, t + at))
    tone(ctx, lp, 'square', freq, t + at, 0.16)
  })
}

const heatUp: Voice = (ctx, out) => {
  const t = ctx.currentTime
  const env = envelope(ctx, out, 0.18, 0.05, 0.6, t)
  const osc = tone(ctx, env, 'sine', 440, t, 0.7)
  osc.frequency.exponentialRampToValueAtTime(880, t + 0.6)
  const osc2 = tone(ctx, envelope(ctx, out, 0.06, 0.05, 0.5, t), 'square', 220, t, 0.6)
  osc2.frequency.exponentialRampToValueAtTime(440, t + 0.6)
}

const VOICES: Record<SoundName, Voice> = { click, unlock, chalk, cash, stinger, heatUp }

function makeNoise(ctx: AudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * NOISE_SECONDS, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1
  return buffer
}

export function createSoundKit(contextFactory: () => AudioContext = () => new AudioContext()): SoundKit {
  let ctx: AudioContext | null = null
  let master: GainNode | null = null
  let noise: AudioBuffer | null = null
  let muted = false
  let volume = DEFAULT_VOLUME
  const custom = new Map<SoundName, AudioBuffer>()

  const unlock = () => {
    if (ctx) {
      if (ctx.state === 'suspended') void ctx.resume()
      return
    }
    try {
      ctx = contextFactory()
      master = ctx.createGain()
      master.gain.value = volume
      master.connect(ctx.destination)
      noise = makeNoise(ctx)
    } catch (error) {
      console.warn('Audio unavailable', error)
      ctx = null
    }
  }

  const play = (name: SoundName, options: PlayOptions = {}) => {
    if (muted || !ctx || !master || !noise) return
    const buffer = custom.get(name)
    if (buffer) {
      const src = ctx.createBufferSource()
      src.buffer = buffer
      src.connect(master)
      src.start()
      return
    }
    VOICES[name](ctx, master, noise, options)
  }

  return {
    unlock,
    play,
    setMuted: (next) => {
      muted = next
    },
    setVolume: (next) => {
      volume = Math.min(1, Math.max(0, next))
      if (master) master.gain.value = volume
    },
    isMuted: () => muted,
    setCustomBuffer: (name, buffer) => {
      custom.set(name, buffer)
    },
    context: () => ctx,
  }
}
