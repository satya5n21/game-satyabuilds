// Every sound is made here with Web Audio: no samples and no files. The tune is original to this game.
import type { Attack, Fx, State } from './rules'

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)
const BEAT = 60 / 96 / 4 // one sixteenth
const ROOTS = [38, 38, 34, 36, 38, 41, 43, 45]
const THIRDS = [3, 3, 4, 4, 3, 4, 3, 4]
// [sixteenth within two bars, note, length in sixteenths]
const BELLS = [[0, 74, 6], [7, 77, 3], [10, 76, 6], [18, 69, 6], [25, 72, 3], [28, 70, 4]]
const LEAD = [[0, 62, 5], [6, 65, 2], [8, 69, 7], [16, 67, 3], [20, 65, 3], [24, 64, 4], [28, 61, 4]]

export function createAudio() {
  let ctx: AudioContext | undefined
  let master: GainNode, effects: GainNode, music: GainNode, tone: BiquadFilterNode, noise: AudioBuffer
  const layers: GainNode[] = []
  let muted = false
  try { muted = localStorage.getItem('small-repairs-muted') === '1' } catch { /* storage may be blocked */ }
  let nextStep = 0, nextAt = 0, stage = 0, playing = false, held = false, swings = 0
  let cue = '', flashed = '', lastSwing = '', lastStep = 0

  function start() {
    if (!ctx) {
      ctx = new AudioContext()
      const limiter = ctx.createDynamicsCompressor()
      limiter.threshold.value = -12
      limiter.ratio.value = 8
      limiter.connect(ctx.destination)
      const gain = (value: number, to: AudioNode) => { const g = ctx!.createGain(); g.gain.value = value; g.connect(to); return g }
      master = gain(muted ? 0 : 0.8, limiter)
      effects = gain(0.8, master)
      music = gain(0.42, master)
      tone = ctx.createBiquadFilter()
      tone.frequency.value = 9000
      tone.connect(music)
      for (let i = 0; i < 3; i++) layers.push(gain(0, tone))
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
      const data = noise.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      // A low wind over the flats, always there.
      const wind = ctx.createBufferSource(), band = ctx.createBiquadFilter(), sway = ctx.createOscillator(), depth = ctx.createGain()
      wind.buffer = noise
      wind.loop = true
      band.type = 'bandpass'; band.frequency.value = 380; band.Q.value = 0.8
      sway.frequency.value = 0.09; depth.gain.value = 170
      sway.connect(depth).connect(band.frequency)
      wind.connect(band).connect(gain(0.05, master))
      wind.start(); sway.start()
    }
    if (!held) void ctx.resume()
  }

  function envelope(out: AudioNode, at: number, peak: number, attack: number, length: number) {
    const g = ctx!.createGain()
    g.gain.setValueAtTime(0.0001, at)
    g.gain.exponentialRampToValueAtTime(peak, at + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + length)
    g.connect(out)
    return g
  }
  function note(out: AudioNode, type: OscillatorType, from: number, to: number, peak: number, length: number, at = ctx!.currentTime, attack = 0.004) {
    const o = ctx!.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(from, at)
    if (to !== from) o.frequency.exponentialRampToValueAtTime(to, at + attack + length)
    o.connect(envelope(out, at, peak, attack, length))
    o.start(at)
    o.stop(at + attack + length + 0.02)
    return o
  }
  function hiss(out: AudioNode, type: BiquadFilterType, from: number, to: number, q: number, peak: number, length: number, at = ctx!.currentTime, attack = 0.004) {
    const s = ctx!.createBufferSource(), f = ctx!.createBiquadFilter()
    s.buffer = noise
    f.type = type; f.Q.value = q
    f.frequency.setValueAtTime(from, at)
    f.frequency.exponentialRampToValueAtTime(to, at + attack + length)
    s.connect(f).connect(envelope(out, at, peak, attack, length))
    s.start(at, Math.random() * 1.5)
    s.stop(at + attack + length + 0.02)
  }
  /** Struck metal: partials that do not line up, the high ones dying first. */
  function clank(base: number, peak: number, length: number) {
    const b = base * (0.95 + Math.random() * 0.1)
    ;[1, 2.32, 3.86, 5.41, 7.9].forEach((ratio, i) => note(effects, 'sine', b * ratio, b * ratio * 0.995, peak / (1 + i * 0.7), length / (1 + i * 0.6)))
    hiss(effects, 'highpass', 3500, 3500, 0.7, peak * 0.7, 0.035)
  }
  function thud(peak: number, from = 120, length = 0.35) {
    note(effects, 'sine', from, 34, peak, length)
    hiss(effects, 'lowpass', 900, 120, 0.8, peak * 0.8, length * 0.8)
  }
  function crumble(peak: number, count: number, spread: number) {
    for (let i = 0; i < count; i++) {
      const at = ctx!.currentTime + Math.random() * spread
      hiss(effects, 'bandpass', 250 + Math.random() * 900, 180, 2.5, peak * (0.4 + Math.random() * 0.6), 0.05 + Math.random() * 0.09, at)
    }
  }
  function whistle(from: number, to: number, peak: number, length: number) {
    note(effects, 'sine', from, to, peak, length, undefined, 0.05)
    note(effects, 'sine', from * 1.5, to * 1.5, peak * 0.3, length, undefined, 0.05)
    hiss(effects, 'bandpass', from * 1.6, to * 1.6, 3, peak * 0.9, length, undefined, 0.03)
  }

  function windup(attack: Attack, length: number) {
    // Each attack has its own warning, so it can be told apart by ear.
    if (attack === 'slam') { hiss(effects, 'lowpass', 160, 700, 2, 0.5, 0.25, undefined, length * 0.7); note(effects, 'sawtooth', 46, 92, 0.12, 0.2, undefined, length * 0.75) }
    if (attack === 'sweep') { hiss(effects, 'bandpass', 220, 900, 3, 0.45, 0.2, undefined, length * 0.7); note(effects, 'triangle', 147, 220, 0.16, 0.2, undefined, length * 0.7) }
    if (attack === 'wave') { note(effects, 'sawtooth', 110, 55, 0.14, length * 0.8, undefined, 0.1); crumble(0.35, 10, length) }
    if (attack === 'slab') { crumble(0.6, 12, length * 0.6); note(effects, 'triangle', 196, 392, 0.12, 0.2, undefined, length * 0.7) }
    if (attack === 'rain') for (let i = 0; i < 6; i++) note(effects, 'sine', hz(86 - i * 3), hz(85 - i * 3), 0.1, 0.5, ctx!.currentTime + i * 0.12)
  }

  function react(e: Fx) {
    if (!ctx || ctx.state !== 'running') return
    if (e.type === 'hit') { clank(520 + (swings % 3) * 70, 0.2, 0.18); crumble(0.3, 3, 0.05) }
    else if (e.type === 'heavy') { clank(330, 0.32, 0.4); thud(0.5, 150, 0.22); crumble(0.5, 7, 0.15) }
    else if (e.type === 'counter') { clank(880, 0.36, 0.75); clank(1320, 0.18, 0.9); thud(0.35, 200, 0.15) }
    else if (e.type === 'hurt') { clank(210, 0.4, 0.3); whistle(1500, 700, 0.16, 0.45) }
    else if (e.type === 'slam') { thud(0.95, 110, 0.5); crumble(0.5, 10, 0.35); hiss(effects, 'bandpass', 1400, 500, 0.8, 0.25, 0.4) }
    else if (e.type === 'wave') { thud(1, 90, 0.8); hiss(effects, 'bandpass', 300, 1600, 0.9, 0.35, 0.9) }
    else if (e.type === 'star') { note(effects, 'sine', 1900, 500, 0.12, 0.25); thud(0.3, 170, 0.15) }
    else if (e.type === 'block') { note(effects, 'triangle', 420, 240, 0.3, 0.12); note(effects, 'sine', 1200, 1500, 0.12, 0.2) }
    else if (e.type === 'throw') hiss(effects, 'bandpass', 300, 900, 1.5, 0.5, 0.35, undefined, 0.1)
    else if (e.type === 'gadget') { clank(700, 0.14, 0.12); note(effects, 'triangle', 330, 880, 0.2, 0.18) }
    else if (e.type === 'empty') { note(effects, 'square', 150, 110, 0.07, 0.12); clank(260, 0.08, 0.06) }
    else if (e.type === 'topple') { thud(1, 80, 1.1); crumble(0.8, 26, 1); whistle(1100, 2100, 0.14, 0.6) }
    else if (e.type === 'shed') { thud(1, 70, 1.3); crumble(0.9, 34, 1.5); note(effects, 'sawtooth', 58, 41, 0.3, 1.5, undefined, 0.15) }
    else if (e.type === 'won') {
      thud(1, 80, 1.6); crumble(0.7, 30, 1.8)
      ;[62, 66, 69, 74, 78, 81, 86].forEach((n, i) => note(master, 'sine', hz(n), hz(n), 0.17, 2.6, ctx!.currentTime + 0.5 + i * 0.16, 0.02))
    } else if (e.type === 'lost') { whistle(900, 180, 0.18, 1.5); thud(0.5, 90, 0.6) }
  }

  /** Sounds that follow the state of the fight rather than single events. */
  function follow(s: State, moving: boolean) {
    if (!ctx || ctx.state !== 'running') return
    const b = s.boss, p = s.pim
    const now = `${b.mode}${b.count}/${b.chain}`
    if (now !== cue) {
      cue = now
      if (b.mode === 'windup') windup(b.attack, b.length)
    }
    // A clear ting on the counter flash, so the timing can be learned by ear.
    if (b.mode === 'windup' && b.attack === 'sweep' && b.t < 0.32 && flashed !== now) {
      flashed = now
      note(effects, 'sine', 1760, 1760, 0.3, 0.3); note(effects, 'sine', 2640, 2640, 0.14, 0.25)
    }
    const swing = p.action === 'swing' || p.action === 'heavy' || p.action === 'dodge' || p.action === 'leap' ? `${p.action}${p.combo}` : ''
    if (swing !== lastSwing) {
      if (p.action === 'swing') { swings++; hiss(effects, 'bandpass', 700, 2400, 1.6, 0.26, 0.12, undefined, 0.03) }
      if (p.action === 'heavy') hiss(effects, 'bandpass', 400, 1900, 1.4, 0.45, 0.2, undefined, 0.05)
      if (p.action === 'dodge') hiss(effects, 'highpass', 900, 3600, 0.8, 0.16, 0.22, undefined, 0.03)
      if (p.action === 'leap') { note(effects, 'triangle', 160, 640, 0.3, 0.3); whistle(1000, 1900, 0.07, 0.4) }
      lastSwing = swing
    }
    if (moving && p.action === 'none' && s.time - lastStep > 0.2) {
      lastStep = s.time
      hiss(effects, 'bandpass', 1100 + Math.random() * 700, 600, 2, 0.1, 0.07)
      note(effects, 'sine', 620 + Math.random() * 120, 500, 0.035, 0.05)
    }
    if (s.time < lastStep) lastStep = 0
  }

  function schedule() {
    if (!ctx || ctx.state !== 'running') return
    const now = ctx.currentTime
    if (nextAt < now) nextAt = now + 0.05
    while (nextAt < now + 0.18) {
      const at = nextAt, i = nextStep % 16, bar = Math.floor(nextStep / 16) % 8, pair = nextStep % 32
      const root = ROOTS[bar], chord = [0, THIRDS[bar], 7, 12]
      if (i === 0) for (const n of [root, root + 7, root + 12 + THIRDS[bar]]) {
        const o = note(layers[0], 'sawtooth', hz(n), hz(n), 0.045, BEAT * 15, at, BEAT * 4)
        o.detune.value = Math.random() * 14 - 7
      }
      for (const [when, n, length] of BELLS) if (when === pair) {
        note(layers[0], 'sine', hz(n), hz(n), 0.14, BEAT * length + 0.5, at)
        note(layers[0], 'sine', hz(n) * 2.76, hz(n) * 2.76, 0.03, 0.25, at)
      }
      if (playing) {
        if (i === 0 || i === 6 || i === 10) note(layers[0], 'triangle', hz(root), hz(root), 0.34, BEAT * 3.4, at)
        if ([0, 3, 6, 8, 11, 14].includes(i)) note(layers[1], 'sine', i % 8 === 0 ? 130 : 190, 52, i % 8 === 0 ? 0.6 : 0.3, 0.2, at)
        if (i === 4 || i === 12) hiss(layers[1], 'bandpass', 1900, 1300, 1.2, 0.3, 0.12, at)
        if (i % 2 === 0) note(layers[1], 'triangle', hz(root + 24 + chord[(i / 2) % 4]), hz(root + 24 + chord[(i / 2) % 4]), 0.12, 0.13, at)
        if (i % 2 === 1 || i % 4 === 0) hiss(layers[2], 'highpass', 6500, 6500, 0.8, i % 4 === 0 ? 0.13 : 0.07, 0.04, at)
        for (const [when, n, length] of LEAD) if (when === pair) for (const tune of [-6, 6]) {
          note(layers[2], 'sawtooth', hz(n), hz(n), 0.085, BEAT * length, at, 0.02).detune.value = tune
        }
      }
      nextStep++
      nextAt += BEAT
    }
  }
  setInterval(schedule, 60)

  function mix(s: State) {
    if (!ctx) return
    const on = s.phase === 'playing'
    if (on !== playing || (on && s.time < 0.1)) { nextStep = on && !playing ? 0 : nextStep; playing = on }
    stage = on ? s.boss.stage : 0
    const levels = [s.phase === 'won' ? 0.35 : 0.9, stage >= 2 ? 0.8 : on ? 0.28 : 0, stage >= 3 ? 0.85 : 0]
    levels.forEach((level, i) => layers[i].gain.setTargetAtTime(level, ctx!.currentTime, 0.6))
    // The music sinks underwater when Pim is one hit from losing, and opens up while Vorrok is down.
    tone.frequency.setTargetAtTime(on && s.pim.hp === 1 ? 700 : s.boss.mode === 'toppled' ? 14000 : 6500, ctx.currentTime, 0.2)
  }

  return {
    start, react, follow, mix,
    hold(on: boolean) { held = on; if (ctx) void (on ? ctx.suspend() : ctx.resume()) },
    get muted() { return muted },
    toggle() {
      muted = !muted
      try { localStorage.setItem('small-repairs-muted', muted ? '1' : '0') } catch { /* storage may be blocked */ }
      if (ctx) master.gain.setTargetAtTime(muted ? 0 : 0.8, ctx.currentTime, 0.03)
    },
    /** For tests: listen to the output level. */
    probe() {
      if (!ctx) return null
      const meter = ctx.createAnalyser()
      meter.fftSize = 2048
      master.connect(meter)
      const data = new Float32Array(2048)
      return () => { meter.getFloatTimeDomainData(data); return { state: ctx!.state, peak: data.reduce((a, v) => Math.max(a, Math.abs(v)), 0) } }
    },
  }
}
