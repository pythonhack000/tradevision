import type { SfxEvent } from './sfx'
import { advance, chordAt, midiToHz, noteAt, START, type Phrase } from './melody'

export type SoundKit = {
  /** Browsers allow audio only after a gesture; call this from one. */
  unlock: () => void
  play: (event: SfxEvent) => void
  /** One soft mallet note, for playing a value under the pointer. */
  tone: (midi: number) => void
}

const MASTER = 0.8
const NOISE_S = 2
const ROOM_S = 1.5
const ROOM_LEVEL = 0.3
const SILENCE = 0.0001

/** Everything a voice needs: where to play, and what chord the site is on. */
type Desk = { ctx: BaseAudioContext; out: AudioNode; noise: AudioBuffer; phrase: Phrase }
type Voice = (desk: Desk, t: number) => void

function decay({ ctx, out }: Desk, peak: number, attack: number, release: number, at: number): GainNode {
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(SILENCE, at)
  gain.gain.exponentialRampToValueAtTime(peak, at + attack)
  gain.gain.exponentialRampToValueAtTime(SILENCE, at + attack + release)
  gain.connect(out)
  return gain
}

function osc({ ctx }: Desk, dest: AudioNode | AudioParam, freq: number, at: number, length: number): OscillatorNode {
  const o = ctx.createOscillator()
  o.type = 'sine'
  o.frequency.setValueAtTime(freq, at)
  o.connect(dest as AudioNode)
  o.start(at)
  o.stop(at + length)
  return o
}

/** Filtered noise: chalk, felt and wood are all made of it. `to` slides the band for a swipe. */
function grain(desk: Desk, at: number, length: number, peak: number, freq: number, q: number, to = freq) {
  const { ctx, noise } = desk
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.Q.value = q
  band.frequency.setValueAtTime(freq, at)
  band.frequency.exponentialRampToValueAtTime(to, at + length)
  band.connect(decay(desk, peak, length * 0.25, length * 0.75, at))
  const src = ctx.createBufferSource()
  src.buffer = noise
  src.connect(band)
  src.start(at, Math.random() * (NOISE_S - length - 0.05))
  src.stop(at + length + 0.02)
}

/** Wooden bar struck with a soft mallet: a round tone, a short overtone two octaves up, a tap. */
function mallet(desk: Desk, at: number, midi: number, peak = 0.28, length = 0.6) {
  const hz = midiToHz(midi)
  osc(desk, decay(desk, peak, 0.003, length, at), hz, at, length + 0.1)
  osc(desk, decay(desk, peak * 0.28, 0.002, 0.09, at), hz * 3.93, at, 0.15)
  grain(desk, at, 0.02, peak * 0.35, 1900, 1.2)
}

/** Glass bell: one sine bends another, so the hit is bright and the tail is pure. */
function bell(desk: Desk, at: number, midi: number, peak = 0.16, length = 1.4) {
  const hz = midiToHz(midi)
  const carrier = osc(desk, decay(desk, peak, 0.004, length, at), hz, at, length + 0.1)
  const bend = desk.ctx.createGain()
  bend.gain.setValueAtTime(hz * 1.6, at)
  bend.gain.exponentialRampToValueAtTime(1, at + length * 0.35)
  bend.connect(carrier.frequency)
  osc(desk, bend, hz * 3.5, at, length * 0.4)
}

function run(notes: readonly number[], gap: number, hit: (midi: number, i: number) => (desk: Desk, at: number) => void): Voice {
  return (desk, t) => notes.forEach((midi, i) => hit(midi, i)(desk, t + i * gap))
}
const strike = (peak: number, length?: number) => (midi: number) => (desk: Desk, at: number) => mallet(desk, at, midi, peak, length)
const ring = (peak: number, length?: number) => (midi: number) => (desk: Desk, at: number) => bell(desk, at, midi, peak, length)

const wood = (desk: Desk, at: number, hz: number, peak: number) => {
  const o = osc(desk, decay(desk, peak, 0.002, 0.07, at), hz, at, 0.1)
  o.frequency.exponentialRampToValueAtTime(hz * 0.6, at + 0.08)
  grain(desk, at, 0.03, peak * 0.6, 1400, 2)
}
const scribble = (strokes: number, peak: number): Voice => (desk, t) => {
  for (let i = 0; i < strokes; i += 1) {
    grain(desk, t + i * 0.085 + Math.random() * 0.015, 0.08 + Math.random() * 0.04, peak * (0.6 + Math.random() * 0.4), 3600 + Math.random() * 1600, 1.1)
  }
}
const chord = (d: Desk) => chordAt(d.phrase.step)
const note = (d: Desk) => noteAt(d.phrase.step)

const ALERT = [81, 86, 90, 81, 86, 90] as const
const WIN = [50, 57, 62, 66, 69, 74, 78, 81, 86] as const
const LOSS = [65, 62, 57, 53] as const
const INCOME = [74, 78, 81, 86, 90] as const

const VOICES: Record<SfxEvent, Voice> = {
  select: (d, t) => mallet(d, t, note(d)),
  move: (d, t) => mallet(d, t, note(d), 0.2, 0.4),
  timeframe: (d, t) => mallet(d, t, note(d) + 12, 0.14, 0.3),
  open: (d, t) => run([chord(d)[0], chord(d)[2]], 0.07, strike(0.22))(d, t),
  back: (d, t) => mallet(d, t, chord(d)[0] - 12, 0.24, 0.35),
  toolPick: (d, t) => { grain(d, t, 0.05, 0.14, 4200, 1.2); mallet(d, t + 0.02, note(d) + 12, 0.13, 0.3) },
  toggle: (d, t) => wood(d, t, 420, 0.28),
  // A felt eraser across the board.
  delete: (d, t) => { grain(d, t, 0.16, 0.6, 900, 0.8, 380); grain(d, t + 0.15, 0.2, 0.5, 700, 0.8, 260) },
  send: (d, t) => { grain(d, t, 0.18, 0.16, 1400, 1, 5200); mallet(d, t + 0.1, chord(d)[4], 0.18, 0.5) },
  aiDone: (d, t) => run([chord(d)[2], chord(d)[4]].map((m) => m + 12), 0.13, ring(0.1))(d, t),
  saved: (d, t) => run(chord(d).slice(0, 4), 0.05, strike(0.22, 0.9))(d, t),
  chalk: scribble(5, 0.2),
  note: scribble(3, 0.16),
  action: (d, t) => { grain(d, t, 0.05, 0.14, 4200, 1.2); mallet(d, t + 0.03, note(d), 0.16, 0.4) },
  // Two knocks on the board.
  heatUp: (d, t) => { wood(d, t, 250, 0.5); wood(d, t + 0.16, 250, 0.5) },
  alert: (d, t) => run(ALERT, 0.15, ring(0.22, 1.1))(d, t),
  income: (d, t) => run(INCOME, 0.06, ring(0.13, 1))(d, t),
  loss: (d, t) => run(LOSS, 0.2, strike(0.3, 1.1))(d, t),
  newHigh: (d, t) => {
    run(WIN, 0.085, strike(0.26, 1.4))(d, t)
    run([78, 81, 86], 0.02, ring(0.12, 2.6))(d, t + WIN.length * 0.085)
  },
}

function makeNoise(ctx: BaseAudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * NOISE_S, ctx.sampleRate)
  buffer.getChannelData(0).forEach((_, i, data) => { data[i] = Math.random() * 2 - 1 })
  return buffer
}

/** A small warm room: noise that fades and darkens, so notes do not end dead. */
function makeRoom(ctx: BaseAudioContext): AudioBuffer {
  const length = Math.round(ctx.sampleRate * ROOM_S)
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
  for (const side of [0, 1]) {
    const data = buffer.getChannelData(side)
    let last = 0
    for (let i = 0; i < length; i += 1) {
      const left = 1 - i / length
      last += (Math.random() * 2 - 1 - last) * (0.1 + 0.5 * left)
      data[i] = last * left ** 3
    }
  }
  return buffer
}

/** Wires dry sound plus room into a limiter, so many notes at once never clip. */
export function buildDesk(ctx: BaseAudioContext): Desk {
  const limiter = ctx.createDynamicsCompressor()
  limiter.connect(ctx.destination)
  const out = ctx.createGain()
  out.gain.value = MASTER
  out.connect(limiter)
  const room = ctx.createConvolver()
  room.buffer = makeRoom(ctx)
  const wet = ctx.createGain()
  wet.gain.value = ROOM_LEVEL
  out.connect(room)
  room.connect(wet)
  wet.connect(limiter)
  return { ctx, out, noise: makeNoise(ctx), phrase: START }
}

/** Events that move the tune on; the rest answer in the chord it is already on. */
const MELODIC: ReadonlySet<SfxEvent> = new Set<SfxEvent>(['select', 'move', 'timeframe', 'toolPick', 'open', 'action', 'send', 'saved'])

export function playOn(desk: Desk, event: SfxEvent, at: number): Desk {
  const next = MELODIC.has(event) ? { ...desk, phrase: advance(desk.phrase, at) } : desk
  VOICES[event](next, at)
  return next
}

export function createSoundKit(contextFactory: () => AudioContext = () => new AudioContext()): SoundKit {
  let ctx: AudioContext | null = null
  let desk: Desk | null = null

  return {
    unlock: () => {
      if (ctx) {
        if (ctx.state === 'suspended') void ctx.resume()
        return
      }
      try {
        ctx = contextFactory()
        desk = buildDesk(ctx)
      } catch (error) {
        console.warn('Audio unavailable', error)
        ctx = null
        desk = null
      }
    },
    play: (event) => {
      if (desk && ctx) desk = playOn(desk, event, ctx.currentTime)
    },
    tone: (midi) => {
      if (desk && ctx) mallet(desk, ctx.currentTime, midi, 0.13, 0.45)
    },
  }
}
