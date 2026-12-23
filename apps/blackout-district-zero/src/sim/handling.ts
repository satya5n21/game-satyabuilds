import { approach, clamp, clamp01, lerp } from '../core/math.ts';
import type { Rng } from '../core/rng.ts';
import { MEDICAL, NOISE } from '../data/balance.ts';
import type { ReloadSeq, WeaponId } from '../data/weapons.ts';
import { type Magazine, type WeaponItem, chamberNext, estimate, loadedRounds, makeMag } from './armoury.ts';
import type { MechSound } from './events.ts';

export type HandState =
  | 'empty' | 'ready' | 'draw' | 'holster' | 'reload' | 'chamber' | 'shellStart' | 'shell' | 'shellEnd' | 'inspect' | 'check' | 'use';

export interface HandInput {
  fire: boolean; firePressed: boolean; ads: boolean; reload: boolean; mode: boolean; inspect: boolean; check: boolean; slot: number;
  bandage: boolean; medkit: boolean;
}

/** What the weapon handling needs from its owner. */
export interface HandHost {
  rng: Rng;
  sprinting: boolean;
  busy: boolean;
  /** 0 in the open, 1 with the muzzle pressed against a wall. */
  obstruction: number;
  crouch: number;
  speed: number;
  airborne: boolean;
  shoot(item: WeaponItem, spread: number): void;
  kick(right: number, up: number): void;
  mech(sound: MechSound, noise: number): void;
  notice(text: string): void;
  healed(item: 'bandage' | 'medkit'): void;
  canUse(item: 'bandage' | 'medkit'): string | null;
}

/** The player's hands: weapon slots, magazines, firing, reloading, switching and medical items. */
export class Handling {
  slots: (WeaponItem | null)[] = [null, null, null];
  active = 2;
  mags: Magazine[] = [];
  shells = 0;
  supplies = { bandage: 0, medkit: 0 };

  state: HandState = 'empty';
  t = 0;
  dur = 0;
  /** Sequence being played by a magazine reload, and the magazine on its way in. */
  seq: ReloadSeq | null = null;
  incoming: Magazine | null = null;
  empty = false;
  using: 'bandage' | 'medkit' | null = null;

  ads = 0;
  bloom = 0;
  shotIndex = 0;
  sinceShot = 9;
  /** Counts shots, so the view can react to each one. */
  shots = 0;
  /** Time left before the weapon can come up from a sprint. */
  private sprintLock = 0;
  private cooldown = 0;
  private buffer = 0;
  private pending = -1;
  /** Pump action: time through the current stroke, or -1. */
  pump = -1;
  private stopLoading = false;

  get weapon(): WeaponItem | null { return this.slots[this.active]; }

  give(item: WeaponItem, slot: number): void { this.slots[slot] = item; }

  spareMags(weapon: WeaponId): Magazine[] { return this.mags.filter((m) => m.weapon === weapon); }
  spareRounds(w: WeaponItem): number {
    return w.def.reload.type === 'tube' ? this.shells : this.spareMags(w.def.id).reduce((n, m) => n + m.rounds, 0);
  }

  /** Weight of everything in the hands and pouches, in kg. */
  weight(): number {
    let kg = 0;
    for (const s of this.slots) if (s) kg += s.def.weight + loadedRounds(s) * 0.012;
    for (const m of this.mags) kg += 0.12 + m.rounds * 0.012;
    return kg + this.shells * 0.045 + this.supplies.bandage * 0.05 + this.supplies.medkit * 0.6;
  }

  private set(state: HandState, dur: number): void { this.state = state; this.t = 0; this.dur = dur; }

  /** Draws the active weapon from nothing, for a fresh start. */
  begin(slot: number): void {
    this.active = slot;
    this.pending = -1; this.seq = null; this.incoming = null; this.using = null; this.pump = -1; this.ads = 0;
    if (this.weapon) this.set('draw', this.weapon.def.handling.draw); else this.set('empty', 0);
  }

  private cancel(): void {
    // A magazine pulled from a pouch but not seated goes back.
    if (this.incoming) { this.mags.push(this.incoming); this.incoming = null; }
    this.seq = null; this.using = null;
  }

  requestSlot(slot: number): void {
    if (slot < 0 || slot > 2 || !this.slots[slot]) return;
    if (this.state === 'holster') { this.pending = slot; return; }
    if (slot === this.active && this.state !== 'draw') return;
    this.cancel();
    this.pending = slot;
    this.set('holster', this.weapon ? this.weapon.def.handling.holster : 0.05);
  }

  /** Whether the hands can take a new action. */
  private free(): boolean { return this.state === 'ready' || this.state === 'inspect' || this.state === 'check'; }

  update(dt: number, input: HandInput, h: HandHost): void {
    this.sinceShot += dt;
    this.cooldown -= dt;
    this.buffer = input.firePressed ? 0.14 : this.buffer - dt;
    const w = this.weapon;
    this.bloom = Math.max(0, this.bloom - (w ? w.def.spread.decay : 5) * dt * (this.sinceShot > 0.1 ? 1 : 0.15));
    if (this.sinceShot > 0.32) this.shotIndex = 0;
    if (h.sprinting || h.busy) this.sprintLock = w ? w.def.handling.sprintOut : 0.15;
    else this.sprintLock = Math.max(0, this.sprintLock - dt);

    this.commands(input, h);
    this.advance(dt, input, h);

    const canAim = !!w && input.ads && (this.state === 'ready' || this.state === 'shellEnd') && !h.sprinting && !h.busy && h.obstruction < 0.55;
    this.ads = approach(this.ads, canAim ? 1 : 0, dt / (w ? w.def.handling.ads : 0.2) * (canAim ? 1 : 1.35));
  }

  private commands(input: HandInput, h: HandHost): void {
    const w = this.weapon;
    if (input.slot >= 0) this.requestSlot(input.slot);
    if (h.busy) return;
    if (this.state === 'use' && (input.firePressed || input.reload || h.sprinting)) {
      h.notice('Treatment interrupted');
      this.cancel();
      if (w) this.set('draw', w.def.handling.draw * 0.7); else this.set('empty', 0);
      return;
    }
    for (const item of ['bandage', 'medkit'] as const) {
      if (!input[item] || !(this.free() || this.state === 'empty')) continue;
      const why = this.supplies[item] <= 0 ? `No ${MEDICAL[item].name.toLowerCase()} left` : h.canUse(item);
      if (why) { h.notice(why); continue; }
      this.using = item;
      this.set('use', MEDICAL[item].time);
      h.mech(item, NOISE.reload * 0.5);
      return;
    }
    if (!w) return;
    if ((this.state === 'shell' || this.state === 'shellStart') && input.firePressed) this.stopLoading = true;
    if (!this.free()) return;
    if (input.reload) this.startReload(h);
    else if (input.mode && w.def.modes.length > 1) { w.mode = (w.mode + 1) % w.def.modes.length; h.mech('selector', 2); }
    else if (input.inspect && this.state === 'ready') { this.set('inspect', 3.4); h.mech('rustle', 1); }
    else if (input.check && this.state === 'ready') { this.set('check', w.def.reload.type === 'tube' ? 1.3 : 1.5); h.mech('magTap', 2); }
  }

  startReload(h: HandHost): void {
    const w = this.weapon;
    if (!w || this.pump >= 0) return;
    const r = w.def.reload;
    if (r.type === 'tube') {
      if (w.tube >= w.def.capacity) return;
      if (this.shells <= 0) { h.notice('No shells left'); return; }
      this.stopLoading = false;
      this.set('shellStart', r.start);
      h.mech('rustle', NOISE.reload * 0.6);
      return;
    }
    // A loaded magazine with an empty chamber only needs the bolt.
    if (w.mag && w.mag.rounds > 0 && !w.chambered) { this.set('chamber', r.chamber); return; }
    const best = this.spareMags(w.def.id).sort((a, b) => b.rounds - a.rounds)[0];
    if (!best || best.rounds <= 0) { h.notice('No magazines left'); return; }
    if (w.mag && best.rounds <= w.mag.rounds) { h.notice('No fuller magazine'); return; }
    this.empty = !w.chambered;
    this.seq = this.empty ? r.empty : r.tactical;
    this.set('reload', this.seq.dur);
    // Resume an interrupted reload where the old magazine already left.
    if (!w.mag) this.t = this.seq.magOut;
    h.mech('rustle', NOISE.reload * 0.6);
  }

  private crossed(at: number, dt: number): boolean { return this.t >= at && this.t - dt < at; }

  private advance(dt: number, input: HandInput, h: HandHost): void {
    const w = this.weapon;
    this.t += dt;
    if (w && this.pump >= 0) this.stroke(w, dt, h);
    switch (this.state) {
      case 'empty': return;
      case 'draw':
        if (this.crossed(0.05, dt)) h.mech('draw', 3);
        if (this.t >= this.dur) this.set('ready', 0);
        return;
      case 'holster':
        if (this.t >= this.dur) {
          if (this.pending >= 0) { this.active = this.pending; this.pending = -1; }
          this.bloom = 0; this.shotIndex = 0; this.pump = this.pump >= 0 ? 0 : -1;
          if (this.weapon) { this.pump = this.weapon.def.reload.type === 'tube' && !this.weapon.chambered && this.weapon.tube > 0 ? 0 : -1; this.set('draw', this.weapon.def.handling.draw); }
          else this.set('empty', 0);
        }
        return;
      case 'reload': if (w && this.seq) this.magReload(w, this.seq, dt, h); return;
      case 'chamber':
        if (this.crossed(this.dur * 0.45, dt) && w) { h.mech('bolt', NOISE.reload); chamberNext(w); }
        if (this.t >= this.dur) this.set('ready', 0);
        return;
      case 'shellStart':
        if (this.t >= this.dur) this.set(this.stopLoading ? 'shellEnd' : 'shell', w && w.def.reload.type === 'tube' ? (this.stopLoading ? w.def.reload.end : w.def.reload.shell) : 0.3);
        return;
      case 'shell': if (w && w.def.reload.type === 'tube') this.loadShell(w, dt, h); return;
      case 'shellEnd':
        if (this.t >= this.dur) { this.set('ready', 0); if (w && !w.chambered && w.tube > 0) this.pump = 0; }
        return;
      case 'use':
        if (this.t >= this.dur && this.using) {
          this.supplies[this.using]--;
          h.healed(this.using);
          this.using = null;
          if (w) this.set('draw', w.def.handling.draw * 0.8); else this.set('empty', 0);
        }
        return;
      case 'inspect': case 'check':
        if (this.state === 'check' && w && this.crossed(this.dur * 0.55, dt)) {
          const tube = w.def.reload.type === 'tube';
          h.notice(tube ? `${w.tube} in the tube` : w.mag ? estimate(w.mag.rounds, w.mag.capacity) : 'No magazine');
        }
        if (this.t >= this.dur || this.buffer > 0 || input.ads) this.set('ready', 0);
        return;
      case 'ready': if (w) this.trigger(w, input, h); return;
    }
  }

  private magReload(w: WeaponItem, seq: ReloadSeq, dt: number, h: HandHost): void {
    if (this.crossed(seq.magOut, dt)) {
      h.mech('magOut', NOISE.reload);
      if (w.mag) { if (w.mag.rounds > 0) this.mags.push(w.mag); w.mag = null; }
    }
    if (!w.mag && !this.incoming && this.t >= seq.magOut + 0.05) {
      const best = this.spareMags(w.def.id).sort((a, b) => b.rounds - a.rounds)[0];
      if (!best) { this.seq = null; this.set('ready', 0); return; }
      this.mags.splice(this.mags.indexOf(best), 1);
      this.incoming = best;
    }
    if (this.crossed(seq.magIn, dt) && this.incoming) {
      h.mech('magIn', NOISE.reload);
      w.mag = this.incoming; this.incoming = null;
    }
    if (seq.bolt !== undefined && this.crossed(seq.bolt, dt)) { h.mech('bolt', NOISE.reload); if (!w.chambered) chamberNext(w); }
    if (this.t >= this.dur) { this.seq = null; this.set('ready', 0); if (!w.chambered && w.mag && w.mag.rounds > 0) this.set('chamber', 0.6); }
  }

  private loadShell(w: WeaponItem, dt: number, h: HandHost): void {
    if (this.crossed(this.dur * 0.62, dt)) { this.shells--; w.tube++; h.mech('shell', NOISE.reload * 0.8); }
    if (this.t < this.dur) return;
    const r = w.def.reload;
    if (r.type !== 'tube') return;
    if (this.stopLoading || this.shells <= 0 || w.tube >= w.def.capacity) this.set('shellEnd', this.stopLoading ? r.end * 0.6 : r.end);
    else this.set('shell', r.shell);
  }

  private stroke(w: WeaponItem, dt: number, h: HandHost): void {
    const total = w.def.reload.type === 'tube' ? w.def.reload.pump : 0.5;
    const before = this.pump;
    if (this.state !== 'ready') return;
    this.pump += dt;
    const passed = (f: number): boolean => before < total * f && this.pump >= total * f;
    if (passed(0.25)) h.mech('pumpBack', NOISE.reload);
    if (passed(0.65)) { h.mech('pumpForward', NOISE.reload); chamberNext(w); }
    if (this.pump >= total) this.pump = -1;
  }

  /** Cone in degrees for the next shot. */
  spread(w: WeaponItem, h: { speed: number; crouch: number; airborne: boolean }): number {
    const s = w.def.spread, a = this.ads;
    let v = lerp(s.hip, s.ads, a) + s.move * clamp01(h.speed / 4) * lerp(1, 0.4, a) + this.bloom * lerp(1, 0.45, a);
    if (h.airborne) v += 3;
    v *= lerp(1, 0.78, h.crouch) * (1 + (1 - w.condition) * 0.6);
    return v;
  }

  private trigger(w: WeaponItem, input: HandInput, h: HandHost): void {
    const mode = w.def.modes[w.mode];
    const wants = mode === 'auto' ? input.fire || this.buffer > 0 : this.buffer > 0;
    if (!wants || h.sprinting || h.busy || this.sprintLock > 0 || this.pump >= 0 || this.cooldown > 0) return;
    if (h.obstruction > 0.6) return;
    if (!w.chambered) {
      const r = w.def.reload;
      if (r.type === 'magazine' && w.mag && w.mag.rounds > 0) { this.buffer = 0; this.set('chamber', r.chamber); return; }
      if (this.buffer > 0) { h.mech('dry', NOISE.dryFire); this.buffer = 0; this.cooldown = 0.2; }
      return;
    }
    this.buffer = 0;
    this.cooldown = Math.max(this.cooldown, -dtSlack) + 60 / w.def.rpm;
    h.shoot(w, this.spread(w, h));
    this.shots++;
    this.sinceShot = 0;
    w.condition = Math.max(0, w.condition - 0.00012 * (w.def.pellets > 1 ? 4 : 1));
    w.chambered = false;
    if (mode === 'pump') { if (w.tube > 0) this.pump = 0; else this.pump = -1; }
    else if (!chamberNext(w)) h.mech('boltLock', 3);
    this.recoil(w, h);
  }

  private recoil(w: WeaponItem, h: HandHost): void {
    const r = w.def.recoil;
    const n = r.pattern.length;
    const i = this.shotIndex < n ? this.shotIndex : r.loopFrom + ((this.shotIndex - r.loopFrom) % (n - r.loopFrom));
    this.shotIndex++;
    this.bloom = clamp(this.bloom + w.def.spread.perShot, 0, w.def.spread.max);
    const m = lerp(r.hipMul, 1, this.ads) * lerp(1, r.crouchMul, h.crouch) * (1 + (1 - w.condition) * 0.4);
    const [x, y] = r.pattern[i];
    h.kick((x + h.rng.gauss() * r.random * 0.6) * m, (y + h.rng.gauss() * r.random * 0.4) * m);
  }

  /** Puts full magazines and shells back, for ammunition crates. */
  restock(magsPerWeapon: number, shells: number): boolean {
    let changed = false;
    for (const s of this.slots) {
      if (!s) continue;
      if (s.def.reload.type === 'tube') { if (this.shells < shells) { this.shells = shells; changed = true; } continue; }
      const own = this.spareMags(s.def.id);
      for (const m of own) if (m.rounds < m.capacity) { m.rounds = m.capacity; changed = true; }
      for (let i = own.length; i < magsPerWeapon; i++) { this.mags.push(makeMag(s.def.id)); changed = true; }
    }
    return changed;
  }
}

/** Lets fast weapons keep their exact rate of fire across frames. */
const dtSlack = 0.02;

