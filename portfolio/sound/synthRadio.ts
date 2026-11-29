// Built-in stations for when no station file is deployed: original lo-fi loops played live through
// Web Audio, so the radio always has music without shipping anyone else's tracks.

export type SynthStation = {
  bpm: number
  /** One chord per bar, as MIDI notes; the lowest note also drives the bass. */
  chords: readonly (readonly number[])[]
  /** 0..1: how much drum kit sits under the chords. */
  drums: number
  /** Pad brightness: low-pass cutoff in Hz. */
  brightness: number
}

/** Four moods matching the station list order: Тема, Welcome, Интро, 24/7. */
export const SYNTH_STATIONS: readonly SynthStation[] = [
  { bpm: 78, chords: [[50, 57, 60, 65], [55, 59, 62, 66], [52, 55, 59, 62], [57, 60, 64, 67]], drums: 1, brightness: 1800 },
  { bpm: 88, chords: [[48, 55, 59, 64], [53, 57, 60, 64], [50, 57, 60, 65], [55, 59, 62, 65]], drums: 0.8, brightness: 2400 },
  { bpm: 70, chords: [[45, 52, 55, 60], [41, 48, 52, 57], [43, 50, 53, 58], [40, 47, 52, 55]], drums: 0.5, brightness: 1400 },
  { bpm: 64, chords: [[47, 54, 57, 62], [52, 55, 59, 62]], drums: 0, brightness: 1100 },
]

export type BeatEvent =
  | { kind: 'chord'; at: number; notes: readonly number[]; length: number }
  | { kind: 'bass'; at: number; note: number; length: number }
  | { kind: 'kick' | 'hat'; at: number }

export function midiToHz(note: number): number {
  return 440 * Math.pow(2, (note - 69) / 12)
}

/** Everything one bar plays, with times in seconds from the bar start. */
export function barEvents(station: SynthStation, bar: number): BeatEvent[] {
  const beat = 60 / station.bpm
  const chord = station.chords[bar % station.chords.length]
  const root = chord[0] - 12
  const events: BeatEvent[] = [
    { kind: 'chord', at: 0, notes: chord, length: beat * 4 },
    { kind: 'bass', at: 0, note: root, length: beat * 1.5 },
    { kind: 'bass', at: beat * 2.5, note: root, length: beat },
  ]
  if (station.drums > 0) {
    events.push({ kind: 'kick', at: 0 }, { kind: 'kick', at: beat * 2.5 })
    for (let i = 0; i < 8; i += 1) if (i % 2 === 1 || station.drums >= 1) events.push({ kind: 'hat', at: (beat / 2) * i })
  }
  return events
}

const LOOKAHEAD_S = 0.4
const TICK_MS = 100

export type SynthRadio = { start: (index: number) => void; stop: () => void; isOn: () => boolean }

export function createSynthRadio(ctx: AudioContext, out: AudioNode): SynthRadio {
  let timer: ReturnType<typeof setInterval> | null = null
  let station = SYNTH_STATIONS[0]
  let nextBarAt = 0
  let bar = 0
  const noise = (() => {
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1
    return buffer
  })()

  function envelope(at: number, peak: number, attack: number, length: number): GainNode {
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(peak, at + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
    gain.connect(out)
    return gain
  }

  function play(event: BeatEvent, barStart: number) {
    const at = barStart + event.at
    if (event.kind === 'chord') {
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = station.brightness
      filter.connect(envelope(at, 0.06, 0.25, event.length))
      for (const note of event.notes) {
        for (const detune of [-6, 6]) {
          const osc = ctx.createOscillator()
          osc.type = 'triangle'
          osc.frequency.value = midiToHz(note)
          osc.detune.value = detune
          osc.connect(filter)
          osc.start(at)
          osc.stop(at + event.length + 0.05)
        }
      }
    } else if (event.kind === 'bass') {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = midiToHz(event.note)
      osc.connect(envelope(at, 0.22, 0.02, event.length))
      osc.start(at)
      osc.stop(at + event.length + 0.05)
    } else if (event.kind === 'kick') {
      const osc = ctx.createOscillator()
      osc.frequency.setValueAtTime(120, at)
      osc.frequency.exponentialRampToValueAtTime(42, at + 0.18)
      osc.connect(envelope(at, 0.35 * station.drums, 0.005, 0.3))
      osc.start(at)
      osc.stop(at + 0.32)
    } else {
      const src = ctx.createBufferSource()
      src.buffer = noise
      const filter = ctx.createBiquadFilter()
      filter.type = 'highpass'
      filter.frequency.value = 7000
      src.connect(filter)
      filter.connect(envelope(at, 0.025 * station.drums, 0.002, 0.06))
      src.start(at, Math.random() * 0.5)
      src.stop(at + 0.08)
    }
  }

  function tick() {
    while (nextBarAt < ctx.currentTime + LOOKAHEAD_S) {
      for (const event of barEvents(station, bar)) play(event, nextBarAt)
      nextBarAt += (60 / station.bpm) * 4
      bar += 1
    }
  }

  return {
    start: (index) => {
      station = SYNTH_STATIONS[((index % SYNTH_STATIONS.length) + SYNTH_STATIONS.length) % SYNTH_STATIONS.length]
      bar = 0
      nextBarAt = ctx.currentTime + 0.05
      if (timer) clearInterval(timer)
      tick()
      timer = setInterval(tick, TICK_MS)
    },
    stop: () => {
      if (timer) clearInterval(timer)
      timer = null
    },
    isOn: () => timer !== null,
  }
}
