import { approach, clamp, clamp01, lerp } from '../core/math.ts';
import type { Rng } from '../core/rng.ts';
import { LONG_RELOAD, MEDICAL, NOISE, WEAR } from '../data/balance.ts';
import { ITEMS, type ItemId } from '../data/items.ts';
import type { ReloadSeq, WeaponId } from '../data/weapons.ts';
import { type Magazine, type WeaponItem, chamberNext, estimate, isLong, makeMag } from './armoury.ts';
import type { MechSound } from './events.ts';
import { Carry, Grid, type Item, type Spot, magItem, weaponItem } from './inventory.ts';

export type HandState =
  | 'empty' | 'ready' | 'draw' | 'holster' | 'reload' | 'chamber' | 'shellStart' | 'shell' | 'shellEnd' | 'inspect' | 'check' | 'use';

export interface HandInput {
  fire: boolean; firePressed: boolean; ads: boolean; reload: boolean; mode: boolean; inspect: boolean; check: boolean; slot: number;
  bandage: boolean; medkit: boolean; food: boolean;
}

/** What can be used straight from the pouches. */
export type Supply = 'bandage' | 'medkit' | 'food';
const SUPPLIES: Supply[] = ['bandage', 'medkit', 'food'];

/** What the weapon handling needs from its owner. */
export interface HandHost {
  rng: Rng;
  sprinting: boolean;
  busy: boolean;
  /** 0 in the open, 1 with the muzzle pressed against a wall. */
  obstruction: number;
  crouch: number;
  health: number;
  speed: number;
  airborne: boolean;
  shoot(item: WeaponItem, spread: number): void;
  kick(right: number, up: number): void;
  mech(sound: MechSound, noise: number): void;
  notice(text: string): void;
  used(kind: Supply, item: ItemId): void;
  canUse(kind: Supply): string | null;
  /** Something that no longer fits anywhere falls to the ground. */
  spill(item: Item): void;
}

const SLOT_IDS = ['primary1', 'primary2', 'sidearm'] as const;

/** The player's hands: weapon slots, magazines, firing, reloading, switching and medical items. */
export class Handling {
  /** Slots, pouches and bags. Weapons and magazines used here are the same objects the inventory screen shows. */
  carry: Carry;
  active = 2;
  /** Weapon put away and hands free, as in the hideout. */
  slung = false;

  state: HandState = 'empty';
  t = 0;
  dur = 0;
  /** Sequence being played by a magazine reload, and the magazine on its way in. */
  seq: ReloadSeq | null = null;
  incoming: Magazine | null = null;
  empty = false;
  using: { kind: Supply; id: ItemId } | null = null;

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
  /** A healing or food key pressed while the hands were busy, kept for a moment. */
  private wish: { kind: Supply; t: number } | null = null;
  /** Pump action: time through the current stroke, or -1. */
  pump = -1;
  private stopLoading = false;
  /** The weapon these hands last knew about, to notice when the inventory changes it. */
  private held: WeaponItem | null = null;

  constructor(carry: Carry) { this.carry = carry; }

  slot(i: number): WeaponItem | null { return this.carry.slots[SLOT_IDS[i]]?.weapon ?? null; }
  get slots(): (WeaponItem | null)[] { return [this.slot(0), this.slot(1), this.slot(2)]; }
  get weapon(): WeaponItem | null { return this.slung ? null : this.slot(this.active); }
  get mags(): Magazine[] { return this.carry.mags().map((i) => i.mag!); }
  get shells(): number { return this.carry.count('12ga'); }
  get supplies(): { bandage: number; medkit: number } { const c = this.carry; return { bandage: c.count('bandage') + c.count('dressing'), medkit: c.count('medkit') + c.count('traumaKit') }; }

  give(item: WeaponItem | null, slot: number): void { this.carry.slots[SLOT_IDS[slot]] = item ? weaponItem(item) : null; }

  spareMags(weapon: WeaponId): Magazine[] { return this.carry.mags(weapon).map((i) => i.mag!); }
  spareRounds(w: WeaponItem): number {
    return w.def.reload.type === 'tube' ? this.shells : this.spareMags(w.def.id).reduce((n, m) => n + m.rounds, 0);
  }
  /** The fullest spare magazine and where it is. */
  private best(weapon: WeaponId): Item | null {
    return this.carry.mags(weapon).reduce<Item | null>((a, b) => (!a || b.mag!.rounds > a.mag!.rounds ? b : a), null);
  }

  private set(state: HandState, dur: number): void { this.state = state; this.t = 0; this.dur = dur; }

  /** Draws the active weapon from nothing, for a fresh start. */
  begin(slot: number): void {
    this.active = slot;
    this.pending = -1; this.seq = null; this.incoming = null; this.using = null; this.pump = -1; this.ads = 0;
    this.held = this.weapon;
    if (this.weapon) this.set('draw', this.weapon.def.handling.draw); else this.set('empty', 0);
  }

  private cancel(h: HandHost): void {
    // A magazine pulled from a pouch but not seated goes back.
    if (this.incoming) { const it = magItem(this.incoming); this.incoming = null; if (!this.carry.stow(it)) h.spill(it); }
    this.seq = null; this.using = null;
  }

  /** Follows changes made on the inventory screen: a new weapon in the slot is drawn, a missing one leaves the hands. */
  private follow(h: HandHost): void {
    if (this.weapon === this.held) return;
    this.cancel(h);
    let slot = this.active;
    if (!this.slung && !this.slot(slot)) slot = [0, 1, 2].find((i) => this.slot(i)) ?? slot;
    this.begin(slot);
  }

  requestSlot(slot: number, h: HandHost): void {
    if (this.slung || slot < 0 || slot > 2 || !this.slot(slot)) return;
    if (this.state === 'holster') { this.pending = slot; return; }
    if (slot === this.active && this.state !== 'draw') return;
    this.cancel(h);
    this.pending = slot;
    this.set('holster', this.weapon ? this.weapon.def.handling.holster : 0.05);
  }

  /** Whether the hands can take a new action. */
  private free(): boolean { return this.state === 'ready' || this.state === 'inspect' || this.state === 'check'; }

  update(dt: number, input: HandInput, h: HandHost): void {
    this.follow(h);
    this.sinceShot += dt;
    this.cooldown -= dt;
    this.buffer = input.firePressed ? 0.14 : this.buffer - dt;
    for (const kind of SUPPLIES) if (input[kind] && !(this.state === 'use' && this.using?.kind === kind)) this.wish = { kind, t: 0.9 };
    if (this.wish && ((this.wish.t -= dt) <= 0 || input.firePressed || input.reload || input.slot >= 0)) this.wish = null;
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
    if (input.slot >= 0) this.requestSlot(input.slot, h);
    if (h.busy) return;
    if (this.state === 'use' && (input.firePressed || input.reload || h.sprinting)) {
      h.notice(this.using?.kind === 'food' ? 'You put the food away' : 'Treatment interrupted');
      this.cancel(h);
      if (w) this.set('draw', w.def.handling.draw * 0.7); else this.set('empty', 0);
      return;
    }
    if (this.wish && (this.free() || this.state === 'empty')) {
      const kind = this.wish.kind; this.wish = null;
      const id = kind === 'food' ? this.carry.food()?.id : this.carry.remedy(kind, h.health); this.carry.aid = null;
      const why = !id ? (kind === 'food' ? 'Nothing to eat' : `No ${MEDICAL[kind].name.toLowerCase()} left`) : h.canUse(kind);
      if (why || !id) { h.notice(why!); return; }
      this.using = { kind, id };
      this.set('use', kind === 'food' ? ITEMS[id].food!.time : MEDICAL[id as keyof typeof MEDICAL].time);
      h.mech(kind === 'food' ? 'rustle' : kind, NOISE.reload * 0.5);
      return;
    }
    if (!w) return;
    if ((this.state === 'shell' || this.state === 'shellStart') && input.firePressed) this.stopLoading = true;
    if (!this.free()) return;
    if (input.reload) this.startReload(h);
    else if (input.mode && w.def.modes.length > 1) { w.mode = (w.mode + 1) % w.def.modes.length; h.mech('selector', 2); }
    else if (input.inspect && this.state === 'ready') { this.set('inspect', w.def.handling.inspect ?? 3.4); h.mech('rustle', 1); }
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
    const best = this.best(w.def.id)?.mag;
    if (!best || best.rounds <= 0) { h.notice(best && this.carry.count(w.def.ammo) ? 'All magazines are empty. Refill them in the inventory' : 'No magazines left'); return; }
    if (w.mag && best.rounds <= w.mag.rounds) { h.notice('No fuller magazine'); return; }
    this.empty = !w.chambered;
    const q = this.empty ? r.empty : r.tactical, slow = LONG_RELOAD;
    this.seq = isLong(best) ? { dur: q.dur * slow, magOut: q.magOut * slow, magIn: q.magIn * slow, ...(q.bolt !== undefined && { bolt: q.bolt * slow }) } : q;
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
          if (this.pending >= 0) { this.active = this.pending; this.pending = -1; this.held = this.weapon; }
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
        if (this.t >= this.dur) {
          this.set('ready', 0); if (w && !w.chambered && w.tube > 0) this.pump = 0;
          // The click that stopped the loading was meant as a shot.
          if (this.stopLoading) { this.stopLoading = false; this.buffer = 0.14; }
        }
        return;
      case 'use':
        if (this.t >= this.dur && this.using) {
          const { kind, id } = this.using;
          this.using = null;
          if (this.carry.spend(id)) h.used(kind, id);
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
      // The old magazine goes into the pouch the new one came from, so nothing is lost and it always fits.
      const best = this.best(w.def.id), from = best && this.carry.holderOf(best);
      if (best && from instanceof Grid) {
        const at: Spot = { x: best.x, y: best.y, rot: best.rot };
        from.remove(best); this.incoming = best.mag!;
        if (w.mag) { const old = magItem(w.mag); w.mag = null; if (!from.put(old, at) && !this.carry.stow(old)) h.spill(old); }
      }
    }
    if (!w.mag && !this.incoming && this.t < seq.magIn) {
      // Picked up again after an interruption: the old magazine already left.
      const best = this.best(w.def.id);
      if (!best) { this.seq = null; this.set('ready', 0); return; }
      this.carry.detach(best); this.incoming = best.mag!;
    }
    if (this.crossed(seq.magIn, dt) && this.incoming) {
      h.mech('magIn', NOISE.reload);
      w.mag = this.incoming; this.incoming = null;
    }
    if (seq.bolt !== undefined && this.crossed(seq.bolt, dt)) { h.mech('bolt', NOISE.reload); if (!w.chambered) chamberNext(w); }
    if (this.t >= this.dur) { this.seq = null; this.set('ready', 0); if (!w.chambered && w.mag && w.mag.rounds > 0) this.set('chamber', 0.6); }
  }

  private loadShell(w: WeaponItem, dt: number, h: HandHost): void {
    // A shell that is not at the port yet goes back.
    if (this.stopLoading && this.t < this.dur * 0.45 && w.def.reload.type === 'tube') { this.set('shellEnd', w.def.reload.end * 0.6); return; }
    if (this.crossed(this.dur * 0.62, dt)) { if (this.carry.spend('12ga')) { w.tube++; h.mech('shell', NOISE.reload * 0.8); } }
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
    v *= lerp(1, 0.78, h.crouch) * (1 + (1 - w.condition) * WEAR.spread);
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
    w.condition = Math.max(0, w.condition - (w.def.pellets > 1 ? WEAR.shell : WEAR.shot));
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
    const m = lerp(r.hipMul, 1, this.ads) * lerp(1, r.crouchMul, h.crouch) * (1 + (1 - w.condition) * WEAR.recoil);
    const [x, y] = r.pattern[i];
    h.kick((x + h.rng.gauss() * r.random * 0.6) * m, (y + h.rng.gauss() * r.random * 0.4) * m);
  }

  /** Puts full magazines and shells back, for ammunition crates. */
  restock(magsPerWeapon: number, shells: number): boolean {
    let changed = false;
    for (const s of this.slots) {
      if (!s) continue;
      if (s.def.reload.type === 'tube') { if (this.shells < shells) changed = this.carry.give('12ga', shells - this.shells) || changed; continue; }
      const own = this.spareMags(s.def.id);
      for (const m of own) if (m.rounds < m.capacity) { m.rounds = m.capacity; changed = true; }
      for (let i = own.length; i < magsPerWeapon; i++) changed = this.carry.stow(magItem(makeMag(s.def.id))) || changed;
    }
    return changed;
  }
}

/** Lets fast weapons keep their exact rate of fire across frames. */
const dtSlack = 0.02;

