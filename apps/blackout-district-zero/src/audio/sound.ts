import { type V3, clamp, clamp01, damp, dirFrom, dist, lerp } from '../core/math.ts';
import { Rng } from '../core/rng.ts';
import { SURFACES, type SurfaceId } from '../data/surfaces.ts';
import { SIGHT } from '../sim/collision.ts';
import type { GameEvent } from '../sim/events.ts';
import type { GameSim } from '../sim/game.ts';
import { fetchAsset } from '../render/photo.ts';
import { type ClipFile, cutClips } from './recorded.ts';
import { type Bank, RATE, buildBank, impulse } from './synth.ts';

export interface Volumes { master: number; effects: number; voices: number; ambience: number }

interface Play { gain?: number; rate?: number; bus?: 'effects' | 'voices'; delay?: number; /** Metres at which the sound has halved. */ near?: number; send?: number; muffle?: number; spatial?: boolean; /** Sounds as if it came out of a small speaker. */ radio?: boolean }

const MAX_VOICES = 56, SPEED_OF_SOUND = 343;

/** Reverb data must match the device's sample rate, unlike ordinary buffers. */
function resample(s: Float32Array, rate: number): Float32Array {
  if (rate === RATE) return s;
  const k = RATE / rate, out = new Float32Array(Math.floor(s.length / k));
  for (let i = 0; i < out.length; i++) { const x = i * k, j = Math.floor(x), f = x - j; out[i] = s[j] * (1 - f) + (s[j + 1] ?? 0) * f; }
  return out;
}

/** Plays simulation events. Distance, walls and rooms shape every sound the same way they shape what enemies hear. */
export class Sound {
  private ctx: AudioContext | null = null;
  private bank: Bank; private buffers = new Map<string, AudioBuffer[]>();
  private master!: GainNode; private tone!: BiquadFilterNode; private bus!: { effects: GainNode; voices: GainNode; ambience: GainNode };
  private room!: GainNode; private street!: GainNode; private windGain!: GainNode; private humGain!: GainNode; private rainGain!: GainNode; private rainTone!: BiquadFilterNode; private plantGain!: GainNode; private windTone!: BiquadFilterNode;
  private volumes: Volumes; private live = 0; private g: GameSim | null = null;
  private eye: V3 = { x: 0, y: 0, z: 0 };
  /** 0 under open sky, 1 in a closed room. */
  indoor = 0; private indoorGoal = 0; private probeT = 0; private breathT = 0; private heartT = 0; private muted = true; private broken = false;

  constructor(volumes: Volumes) { this.volumes = volumes; this.bank = buildBank(); }

  /** Puts the recorded sounds in place of the generated ones. If they cannot be read, the generated ones stay. */
  async load(): Promise<void> {
    try {
      const [file, data] = await Promise.all([fetchAsset('sounds.json').then((r) => r.json() as Promise<ClipFile>), fetchAsset('sounds.mp3').then((r) => r.arrayBuffer())]);
      const all = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(data);
      for (const [k, takes] of cutClips(file, all.getChannelData(0))) this.bank.set(k, takes);
    } catch (e) { console.warn('Recorded sounds are unavailable, so generated ones are used', e); }
  }

  /** Browsers only allow sound after a click or key press. */
  start(): void {
    if (this.ctx) { if (this.ctx.state !== 'running') void this.ctx.resume(); return; }
    if (this.broken) return;
    // Without a working sound device the game stays silent but playable.
    try { this.build(new AudioContext({ latencyHint: 'interactive' })); } catch (e) { this.ctx = null; this.broken = true; console.warn('Sound is unavailable', e); }
  }

  private build(c: AudioContext): void {
    this.ctx = c;
    for (const [k, takes] of this.bank) this.buffers.set(k, takes.map((s) => { const b = c.createBuffer(1, s.length, RATE); b.copyToChannel(s as Float32Array<ArrayBuffer>, 0); return b; }));
    const gain = (v: number, to: AudioNode): GainNode => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    const limit = c.createDynamicsCompressor(); limit.threshold.value = -11; limit.knee.value = 9; limit.ratio.value = 9; limit.attack.value = 0.002; limit.release.value = 0.14; limit.connect(c.destination);
    this.tone = c.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 20000; this.tone.connect(limit);
    this.master = gain(0, this.tone);
    this.bus = { effects: gain(1, this.master), voices: gain(1, this.master), ambience: gain(1, this.master) };
    const reverb = (kind: 'room' | 'street'): GainNode => { const v = c.createConvolver(), [l, r] = impulse(kind, new Rng(kind.length)).map((s) => resample(s, c.sampleRate)), b = c.createBuffer(2, l.length, c.sampleRate); b.copyToChannel(l as Float32Array<ArrayBuffer>, 0); b.copyToChannel(r as Float32Array<ArrayBuffer>, 1); v.buffer = b; v.connect(this.bus.effects); return gain(0, v); };
    this.room = reverb('room'); this.street = reverb('street');
    const loop = (key: string, to: AudioNode): void => { const s = c.createBufferSource(); s.buffer = this.buffers.get(key)![0]; s.loop = true; s.connect(to); s.start(); };
    this.windTone = c.createBiquadFilter(); this.windTone.type = 'lowpass'; this.windTone.frequency.value = 2500;
    this.windGain = gain(0, this.bus.ambience); this.windTone.connect(this.windGain); loop('wind', this.windTone);
    this.humGain = gain(0, this.bus.ambience); loop('hum', this.humGain);
    this.rainTone = c.createBiquadFilter(); this.rainTone.type = 'lowpass'; this.rainTone.frequency.value = 9000; this.rainGain = gain(0, this.bus.ambience); this.rainTone.connect(this.rainGain); loop('rain', this.rainTone);
    this.plantGain = gain(0, this.bus.ambience); loop('plant', this.plantGain);
    this.setVolumes(this.volumes); this.mute(this.muted);
  }

  setVolumes(v: Volumes): void {
    this.volumes = v; if (!this.ctx) return;
    this.bus.effects.gain.value = v.effects; this.bus.voices.gain.value = v.voices; this.bus.ambience.gain.value = v.ambience; this.mute(this.muted);
  }

  /** Fades the world out while a menu is open. */
  mute(on: boolean): void { this.muted = on; if (this.ctx) this.master.gain.setTargetAtTime(this.volumes.master * (on ? 0 : 0.9), this.ctx.currentTime, 0.06); }

  /** Interface sounds bypass the world mix. */
  ui(kind: 'move' | 'press' | 'clear' | 'item' | 'deny' | 'tick' | 'goal' | 'out'): void {
    const c = this.ctx; if (!c) return;
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = this.buffers.get(kind === 'clear' ? 'clear' : `ui:${kind}`)![0]; g.gain.value = this.volumes.master * this.volumes.effects; s.connect(g).connect(c.destination); s.start();
  }

  private play(key: string, pos: V3 | null, o: Play = {}): void {
    const c = this.ctx, takes = this.buffers.get(key);
    if (!c || !takes || c.state !== 'running' || this.live >= MAX_VOICES) return;
    let gain = o.gain ?? 1, cut = o.muffle ?? 20000, d = 0, delay = o.delay ?? 0;
    const spatial = pos !== null && o.spatial !== false;
    if (pos && spatial) {
      d = dist(pos, this.eye);
      const walls = d > 0.8 && this.g ? this.g.world.countBetween(this.eye, pos, SIGHT, 4) : 0, near = o.near ?? 7;
      gain *= (near / (near + Math.max(0, d - 0.7))) * 0.62 ** walls;
      cut = Math.min(cut, 19000 * Math.exp(-d / 60) * 0.36 ** walls + 260); delay += d / SPEED_OF_SOUND;
      if (gain < 0.0025) return;
    }
    const s = c.createBufferSource(), v = c.createGain();
    s.buffer = takes[Math.floor(Math.random() * takes.length)]; s.playbackRate.value = (o.rate ?? 1) * (0.97 + Math.random() * 0.06); v.gain.value = gain;
    let head: AudioNode = s;
    if (cut < 16000) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.4; f.frequency.value = cut; head = head.connect(f); }
    if (o.radio) { const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 0.8; head = head.connect(f); }
    head.connect(v);
    const bus = this.bus[o.bus ?? 'effects'], send = (o.send ?? 0.3) * (1 + d * 0.02);
    if (spatial && pos) {
      const p = c.createPanner(); p.panningModel = d < 45 && this.live < 26 ? 'HRTF' : 'equalpower'; p.distanceModel = 'linear'; p.rolloffFactor = 0;
      p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; v.connect(p); p.connect(bus);
    } else v.connect(bus);
    if (send > 0.01) { const r = c.createGain(); r.gain.value = send; v.connect(r); r.connect(this.room); r.connect(this.street); }
    this.live++; s.onended = () => { this.live--; };
    s.start(c.currentTime + delay);
  }

  /** Where a casing lands, reported by the effects. */
  casing(p: V3, shell: boolean, surface: SurfaceId): void { const soft = SURFACES[surface].step === 'soft'; this.play(shell ? 'hull' : 'casing', p, { gain: soft ? 0.12 : 0.42, near: 2.4, send: 0.2 }); }

  handle(e: GameEvent, g: GameSim): void {
    if (!this.ctx) return;
    this.g = g;
    switch (e.type) {
      case 'shot': {
        const own = e.actor === 0, open = 1 - this.indoor;
        if (own) {
          // A suppressor takes the crack and most of the echo away.
          if (e.quiet) { this.play(`shot:${e.weapon}`, null, { gain: 0.42, send: 0.1, muffle: 2600, rate: 1.12 }); this.play(`tailIn:${e.weapon}`, null, { gain: this.indoor * 0.22, send: 0, muffle: 1800 }); return; }
          this.play(`shot:${e.weapon}`, null, { gain: 0.95, send: 0.22 });
          this.play(`tailOut:${e.weapon}`, null, { gain: 0.85 * open + 0.12, send: 0 }); this.play(`tailIn:${e.weapon}`, null, { gain: this.indoor, send: 0 });
          return;
        }
        const d = dist(e.pos, this.eye), close = clamp01(1.25 - d / 48);
        if (close > 0) this.play(`shot:${e.weapon}`, e.pos, { gain: 1.15 * close, near: 13, send: 0.4 });
        this.play(`far:${e.weapon}`, e.pos, { gain: 0.35 + 0.65 * (1 - close), near: 26, send: 0.35 });
        // Far shots bring their own echo.
        if (close > 0) this.play(`tailOut:${e.weapon}`, e.pos, { gain: (0.6 * open + 0.15) * close, near: 32, send: 0 });
        return;
      }
      case 'impact': {
        const s = SURFACES[e.surface];
        this.play(`impact:${s.hole}`, e.pos, { gain: 0.35 + e.energy * 0.4, near: 5 });
        if (s.sparks > 0.2 && Math.random() < s.sparks * 0.3) this.play('ricochet', e.pos, { gain: 0.5, near: 9 });
        return;
      }
      case 'hit':
        if (e.victim === 0) { this.play(e.armoured ? 'impact:plate' : 'impact:flesh', null, { gain: 0.95, rate: 0.85, send: 0.05 }); return; }
        this.play(e.armoured ? 'impact:plate' : 'impact:flesh', e.pos, { gain: 0.95, near: 11 });
        // A quiet cue at the ear, so hits register at any range.
        if (e.attacker === 0) this.play(e.armoured ? 'impact:plate' : 'impact:flesh', null, { gain: e.killed ? 0.3 : 0.16, rate: e.killed ? 0.72 : 1.2, send: 0 });
        return;
      case 'nearMiss': if (e.victim === 0) this.play('whiz', e.pos, { gain: clamp(1.1 - e.distance * 0.35, 0.25, 1), near: 6, send: 0.15 }); return;
      case 'step': { const own = e.actor === 0, k = `step:${SURFACES[e.surface].step}`; this.play(k, own ? null : e.pos, own ? { gain: 0.1 + e.loudness * 0.3, send: 0.12, rate: 0.98 } : { gain: 0.35 + e.loudness * 0.75, near: 4.5, send: 0.25, rate: 0.93 }); return; }
      case 'land': this.play('land', e.actor === 0 ? null : e.pos, { gain: clamp(e.speed / 9, 0.25, 0.9) }); this.play(`step:${SURFACES[e.surface].step}`, e.actor === 0 ? null : e.pos, { gain: 0.5 }); return;
      case 'vault': this.play('vault', e.actor === 0 ? null : e.pos, { gain: 0.6 }); return;
      case 'mech': this.play(`mech:${e.sound}`, e.actor === 0 ? null : e.pos, e.actor === 0 ? { gain: 0.62, send: 0.12, rate: e.weapon === 'tarnp9' ? 1.16 : e.weapon === 'vesk9' ? 1.07 : e.weapon === 'brack12' ? 0.93 : 1 } : { gain: 0.8, near: 3.5 }); return;
      case 'callout': this.play(`voice:${e.line}`, e.pos, { gain: 1.05, near: 9, bus: 'voices', send: 0.35, ...this.voice(e.actor, g) }); return;
      case 'machine': {
        const k = { lift: e.on ? 'lift' : 'halt', generator: 'generator', lock: 'lock', wires: 'wires' }[e.kind]; this.play(k, e.pos, { gain: e.kind === 'wires' ? 0.6 : 0.95, near: e.kind === 'generator' ? 14 : 7 }); return;
      }
      case 'alarm':
        if (e.phase === 'raised' && e.how === 'panel') for (let i = 0; i < 3; i++) this.play('siren', e.pos, { gain: 0.9, near: 34, delay: i * 5.9, send: 0.5 });
        else if (e.phase === 'calling' || e.phase === 'raised' || (e.phase === 'stopped' && e.how === 'radio')) this.play('squelch', e.pos, { gain: 0.8, near: 6 });
        return;
      case 'beep': this.play('beep', null, { gain: 0.35 + e.strength * 0.5, rate: 0.8 + e.strength * 0.55, send: 0 }); return;
      case 'document': this.play('paper', null, { gain: 0.8, send: 0.1 }); return;
      case 'door': this.play(e.open ? 'doorOpen' : 'doorClose', e.pos, { gain: 0.8, near: 5 }); return;
      case 'glass': this.play('glass', e.pos, { gain: 1, near: 8 }); return;
      case 'target': this.play(e.zone === 'centre' ? 'centre' : 'plate', e.pos, { gain: 0.8, near: 12 }); return;
      case 'cleared': this.ui('clear'); return;
      case 'objective': this.ui(e.done ? 'goal' : 'deny'); return;
      case 'extract': this.ui(e.phase === 'done' ? 'out' : e.phase === 'left' ? 'deny' : 'tick'); return;
    }
  }

  private voice(actor: number, g: GameSim): Play {
    const f = g.enemies.find((e) => e.id === actor)?.faction;
    return { rate: (0.94 + ((actor * 37) % 13) * 0.01) * (f?.voice.pitch ?? 1), radio: !!f?.voice.radio };
  }

  update(g: GameSim, dt: number): void {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    this.g = g; const p = g.player; this.eye = p.eye();
    const l = c.listener, f = dirFrom(p.yaw, p.pitch), u = dirFrom(p.yaw, p.pitch + Math.PI / 2);
    if (l.positionX) { l.positionX.value = this.eye.x; l.positionY.value = this.eye.y; l.positionZ.value = this.eye.z; l.forwardX.value = f.x; l.forwardY.value = f.y; l.forwardZ.value = f.z; l.upX.value = u.x; l.upY.value = u.y; l.upZ.value = u.z; }
    else { l.setPosition(this.eye.x, this.eye.y, this.eye.z); l.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); }
    this.probeT -= dt;
    if (this.probeT <= 0) {
      this.probeT = 0.2;
      let hits = 0;
      for (let i = 0; i < 9; i++) if (g.world.raycast(this.eye, i === 0 ? { x: 0, y: 1, z: 0 } : dirFrom((i * Math.PI) / 4, i % 2 ? 0.95 : 0.6), 16, SIGHT)) hits++;
      this.indoorGoal = clamp01((hits / 9 - 0.35) / 0.5);
    }
    this.indoor = damp(this.indoor, this.indoorGoal, 5, dt);
    const t = c.currentTime, set = (a: AudioParam, v: number): void => { a.setTargetAtTime(v, t, 0.05); };
    set(this.room.gain, 0.5 * this.indoor); set(this.street.gain, 0.42 * (1 - this.indoor)); const deep = clamp01((-1 - this.eye.y) / 4), W = g.condition, wind = g.level.safe ? 0.3 : 0.45 + (W?.wind ?? 0.5) * 0.75, wet = W?.rain ?? 0;
    set(this.windGain.gain, lerp(0.34, 0.1, this.indoor) * wind * (1 - deep)); set(this.rainGain.gain, wet * lerp(0.5, 0.26, this.indoor) * (1 - deep * 0.97)); set(this.rainTone.frequency, lerp(9000, 900, this.indoor)); set(this.plantGain.gain, deep * 0.3); set(this.windTone.frequency, lerp(2600, 320, this.indoor)); set(this.humGain.gain, this.indoor * 0.035);
    // Pain and close misses dull the world for a moment.
    set(this.tone.frequency, p.dead ? 500 : lerp(20000, 1700, clamp01(p.suppression * 0.55 + clamp01(p.recentDamage / 60) * 0.7)));
    this.breathT -= dt; this.heartT -= dt;
    const tired = 1 - p.stamina / 100;
    if (!p.dead && tired > 0.5 && this.breathT <= 0) { this.breathT = lerp(1.35, 0.85, tired); this.play('breath', null, { gain: (tired - 0.4) * 0.75, send: 0, rate: 1.05 }); }
    if (!p.dead && p.health < 40 && this.heartT <= 0) { this.heartT = lerp(0.62, 1, p.health / 40); this.play('heart', null, { gain: lerp(0.8, 0.3, p.health / 40), send: 0 }); }
  }
}
