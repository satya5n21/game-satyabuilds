import { type V3, DEG, approach, clamp, clamp01, copy, damp, dirFrom, lerp, rightOf, smooth, v3 } from '../core/math.ts';
import { ARMOUR, BLEEDING, LIGHT_SEEN, MEDICAL, NOISE, PLAYER, SUPPRESSION } from '../data/balance.ts';
import { SURFACES } from '../data/surfaces.ts';
import type { MechSound, Zone } from './events.ts';
import type { WeaponItem } from './armoury.ts';
import { type Body, BULLET, MOVE } from './collision.ts';
import type { GameSim } from './game.ts';
import { ITEMS, type ItemId } from '../data/items.ts';
import { Handling, type HandHost, type HandInput, type Supply } from './handling.ts';
import { type Pose, coneDir } from './hitbox.ts';
import { type Carry, type Item, makeItem } from './inventory.ts';

export interface PlayerInput extends HandInput {
  forward: number; right: number; sprint: boolean; walk: boolean; crouch: boolean; jump: boolean; lean: number;
  interact: boolean;
  /** Switches the flashlight. */
  torch: boolean;
}

export const idleInput = (): PlayerInput => ({
  forward: 0, right: 0, sprint: false, walk: false, crouch: false, jump: false, lean: 0, interact: false, torch: false,
  fire: false, firePressed: false, ads: false, reload: false, mode: false, inspect: false, check: false, slot: -1, bandage: false, medkit: false, food: false,
});
/** The same input without its one-time presses, for the later parts of a split frame. */
export const heldInput = (i: PlayerInput): PlayerInput => ({ ...i, firePressed: false, reload: false, mode: false, inspect: false, check: false, slot: -1, bandage: false, medkit: false, food: false, jump: false, interact: false, torch: false });

interface Vault { from: V3; to: V3; top: number; t: number; dur: number; over: boolean }

export class Player implements HandHost {
  readonly id = 0;
  readonly hands: Handling;
  readonly body: Body;
  yaw = 0;
  pitch = 0;
  crouch = 0;
  lean = 0;
  stamina = PLAYER.stamina.max;
  health = PLAYER.health;
  /** Food at work: seconds left, faster recovery and cheaper effort. */
  meal = { left: 0, regen: 1, use: 1 };
  bleeding = false;
  suppression = 0;
  dead = false;
  /** The light on the shoulder strap. Everybody can see it. */
  torch = false;
  /** Whether the light on the weapon in hand is used instead, which is brighter and easier to see. */
  get beam(): boolean { return this.torch && !!this.hands.weapon?.parts.light && this.hands.state !== 'use' && !this.sprinting; }
  /** How much sooner a lit player is noticed. */
  get glare(): number { return !this.torch ? 1 : this.beam ? LIGHT_SEEN.weapon : LIGHT_SEEN.shoulder; }
  vault: Vault | null = null;
  sprinting = false;
  walking = false;
  obstruction = 0;
  /** Walk cycle, one unit per step. Drives footsteps and weapon bob together. */
  stride = 0;
  /** Offset between the eyes and the muzzle line in radians: sway the player has to fight. */
  aimYaw = 0;
  aimPitch = 0;
  /** Eye height that hides the small jumps made by stairs. */
  eyeLift = 0;
  lastLanding = 0;
  recentDamage = 0;
  sinceHurt = 99;
  readonly pose: Pose = { pos: v3(), yaw: 0, crouch: 0, lean: 0 };
  private g: GameSim;
  private pendUp = 0; private pendRight = 0;
  private climbUp = 0; private climbRight = 0;
  private staminaWait = 0;
  private exhausted = false;
  private swayT = 0;
  private lastShot = { id: -1, dealt: 0 };

  constructor(g: GameSim, pos: V3, yaw: number, carry: Carry) {
    this.g = g;
    this.hands = new Handling(carry);
    this.body = { pos: copy(pos), vel: v3(), radius: PLAYER.radius, height: PLAYER.standHeight, grounded: true, surface: 'concrete' };
    this.yaw = yaw;
    this.syncPose();
  }

  get rng() { return this.g.rng; }
  get pos(): V3 { return this.body.pos; }
  get speed(): number { return Math.hypot(this.body.vel.x, this.body.vel.z); }
  get airborne(): boolean { return !this.body.grounded && !this.vault; }
  get busy(): boolean { return this.vault !== null || this.dead; }

  get carry(): Carry { return this.hands.carry; }
  /** Durability left on what is worn. Setting it on an empty slot puts a new one on. */
  get vest(): number { return this.carry.slots.armour?.wear ?? 0; }
  set vest(v: number) { this.wear('armour', 'patrolVest', v); }
  get helmet(): number { return this.carry.slots.helmet?.wear ?? 0; }
  set helmet(v: number) { this.wear('helmet', 'ridgeHelmet', v); }
  private wear(slot: 'armour' | 'helmet', id: ItemId, v: number): void {
    const s = this.carry.slots;
    if (!s[slot] && v > 0) s[slot] = makeItem(id);
    if (s[slot]) s[slot].wear = v;
  }

  /** 1 when light, falling towards `slow` when heavily loaded. */
  loadFactor(): number {
    const { free, heavy, slow } = PLAYER.weight;
    return lerp(1, slow, clamp01((this.carry.weight() - free) / (heavy - free)));
  }

  eye(): V3 {
    const h = lerp(PLAYER.standEye, PLAYER.crouchEye, smooth(this.crouch));
    const r = rightOf(this.yaw), o = this.lean * PLAYER.lean.offset;
    return { x: this.pos.x + r.x * o, y: this.pos.y + h + this.eyeLift - Math.abs(this.lean) * 0.05, z: this.pos.z + r.z * o };
  }

  /** Direction the weapon points, which can differ slightly from the view. */
  aimDir(): V3 { return dirFrom(this.yaw + this.aimYaw, this.pitch + this.aimPitch); }

  look(right: number, up: number): void {
    if (this.dead) return;
    this.yaw -= right;
    this.pitch = clamp(this.pitch + up, -1.5, 1.5);
    // Pulling down against recoil uses up the part that would settle by itself.
    if (up < 0 && this.climbUp > 0) this.climbUp = Math.max(0, this.climbUp + up);
    if (right * this.climbRight > 0) this.climbRight = Math.sign(this.climbRight) * Math.max(0, Math.abs(this.climbRight) - Math.abs(right));
  }

  update(dt: number, input: PlayerInput): void {
    this.sinceHurt += dt;
    this.suppression = Math.max(0, this.suppression - SUPPRESSION.decay * dt);
    this.recentDamage = Math.max(0, this.recentDamage - dt * 40);
    if (this.meal.left > 0 && (this.meal.left -= dt) <= 0) { this.meal = { left: 0, regen: 1, use: 1 }; this.notice('The meal has worn off'); }
    if (this.dead) { this.fall(dt); return; }
    if (this.bleeding) {
      this.health -= BLEEDING.perSecond * dt;
      if (this.health <= 0) { this.die(-1, null, null, 0); return; }
    }
    if (input.torch) { this.torch = !this.torch; this.mech('selector', 1); }
    this.stance(dt, input);
    if (this.vault) this.stepVault(dt); else this.move(dt, input);
    this.eyeLift = damp(this.eyeLift, 0, 14, dt);
    this.settleRecoil(dt);
    this.sway(dt);
    this.probeWall(dt);
    this.hands.update(dt, input, this);
    this.syncPose();
  }

  private syncPose(): void {
    this.pose.pos = this.pos; this.pose.yaw = this.yaw; this.pose.crouch = smooth(this.crouch); this.pose.lean = this.lean;
  }

  private stance(dt: number, input: PlayerInput): void {
    let want = input.crouch ? 1 : 0;
    if (!want && this.crouch > 0.01 && !this.g.world.fits(this.pos.x, this.pos.z, PLAYER.radius * 0.9, this.pos.y + 0.5, this.pos.y + PLAYER.standHeight)) want = 1;
    this.crouch = approach(this.crouch, want, dt / 0.22);
    this.body.height = lerp(PLAYER.standHeight, PLAYER.crouchHeight, this.crouch);
    // Leaning stops where a wall begins.
    let lean = this.sprinting || this.vault ? 0 : input.lean;
    if (lean) {
      const from = { x: this.pos.x, y: this.pos.y + lerp(PLAYER.standEye, PLAYER.crouchEye, this.crouch), z: this.pos.z };
      const r = rightOf(this.yaw), d = { x: r.x * lean, y: 0, z: r.z * lean };
      const hit = this.g.world.raycast(from, d, PLAYER.lean.offset + 0.18, MOVE);
      if (hit) lean *= clamp01((hit.t - 0.18) / PLAYER.lean.offset);
    }
    this.lean = damp(this.lean, lean, PLAYER.lean.rate * 1.6, dt);
    if (Math.abs(this.lean - lean) < 0.003) this.lean = lean;
  }

  private move(dt: number, input: PlayerInput): void {
    const b = this.body, S = PLAYER.speed, st = PLAYER.stamina;
    const l = Math.hypot(input.forward, input.right);
    const f = l > 1 ? input.forward / l : input.forward, r = l > 1 ? input.right / l : input.right;
    const w = this.hands.weapon;
    const load = this.loadFactor();

    if (this.stamina <= 0) this.exhausted = true;
    if (this.stamina > st.exhausted) this.exhausted = false;
    this.sprinting = input.sprint && f > 0.5 && Math.abs(r) < 0.8 && !input.ads && this.crouch < 0.5 && b.grounded && !this.exhausted
      && this.hands.state !== 'use' && this.hands.sinceShot > 0.15 && !(input.fire && this.hands.state === 'ready' && w?.def.modes[w.mode] === 'auto');
    this.walking = input.walk && !this.sprinting;

    let speed = this.sprinting ? S.sprint : lerp(this.walking ? S.walk : S.run, this.walking ? S.crouchWalk : S.crouch, this.crouch);
    if (f < -0.1) speed *= 0.82;
    if (w) speed *= w.def.handling.moveMul * lerp(1, w.def.handling.adsMoveMul, this.hands.ads);
    if (this.hands.state === 'use') speed *= 0.55;
    if (Math.abs(this.lean) > 0.4) speed *= 0.65;
    speed *= load;

    const fw = dirFrom(this.yaw, 0), rt = rightOf(this.yaw);
    const tx = (fw.x * f + rt.x * r) * speed, tz = (fw.z * f + rt.z * r) * speed;
    const rate = b.grounded ? (l > 0.05 ? PLAYER.accel : PLAYER.decel) : PLAYER.airAccel;
    const ex = tx - b.vel.x, ez = tz - b.vel.z, el = Math.hypot(ex, ez), step = Math.min(el, rate * dt);
    if (el > 1e-6 && (b.grounded || l > 0.05)) { b.vel.x += (ex / el) * step; b.vel.z += (ez / el) * step; }

    if (this.sprinting && this.speed > 3) { this.stamina = Math.max(0, this.stamina - (st.sprint / load) * this.meal.use * dt); this.staminaWait = st.regenDelay; }
    this.staminaWait -= dt;
    if (this.staminaWait <= 0) this.stamina = Math.min(st.max, this.stamina + st.regen * this.meal.regen * (this.speed < 0.5 ? 1.35 : 1) * dt);

    if (input.jump && b.grounded && !this.tryVault(f)) {
      if (this.crouch < 0.3 && this.stamina > 6) {
        b.vel.y = PLAYER.jumpSpeed; b.grounded = false; this.spend(st.jump);
        this.g.emit({ type: 'step', actor: 0, pos: copy(this.pos), surface: b.surface, loudness: 0.7, noise: NOISE.run * SURFACES[b.surface].stepNoise });
      }
    } else if (input.jump && !b.grounded) this.tryVault(f);
    if (this.vault) return;

    const x = this.pos.x, y = this.pos.y, z = this.pos.z;
    const landed = this.g.world.moveBody(b, dt, PLAYER.gravity, PLAYER.stepUp);
    const rise = this.pos.y - y;
    if (b.grounded && !landed && Math.abs(rise) > 0.02 && Math.abs(rise) <= PLAYER.stepUp + 0.01) this.eyeLift = clamp(this.eyeLift - rise, -0.5, 0.5);
    // Real speed after collisions, so running into a wall is silent.
    const moved = Math.hypot(this.pos.x - x, this.pos.z - z) / Math.max(dt, 1e-5);
    if (landed > 2.2) {
      this.lastLanding = landed;
      this.g.emit({ type: 'land', actor: 0, pos: copy(this.pos), surface: b.surface, speed: landed, noise: NOISE.land * clamp(landed / 5, 0.5, 1.6) });
      if (landed > 9) this.hurt((landed - 9) * 11, 'limb', -1, -1, { x: 0, y: -1, z: 0 }, 0);
    } else if (!b.grounded || !landed) this.lastLanding = 0;
    if (b.grounded && moved > 0.35) this.footsteps(moved, dt);
  }

  private spend(amount: number): void { this.stamina = Math.max(0, this.stamina - amount); this.staminaWait = PLAYER.stamina.regenDelay; }

  private footsteps(speed: number, dt: number): void {
    const before = Math.floor(this.stride);
    this.stride += (speed * dt) / (0.62 + speed * 0.19);
    if (Math.floor(this.stride) === before) return;
    const quiet = this.crouch > 0.5 ? NOISE.crouch : this.walking || speed < 2 ? NOISE.walk : this.sprinting ? NOISE.sprint : NOISE.run;
    this.g.emit({
      type: 'step', actor: 0, pos: copy(this.pos), surface: this.body.surface,
      loudness: clamp01(quiet / NOISE.sprint), noise: quiet * SURFACES[this.body.surface].stepNoise,
    });
  }

  /** Climbs over or onto something between knee and chest height straight ahead. */
  private tryVault(forward: number): boolean {
    const V = PLAYER.vault, W = this.g.world;
    if (forward < 0.3 || this.stamina < 4) return false;
    const f = dirFrom(this.yaw, 0), p = this.pos;
    let edge = -1, top = -Infinity;
    for (let d = 0.3; d <= V.reach; d += 0.09) {
      const g = W.ground(p.x + f.x * d, p.z + f.z * d, 0.1, p.y + V.max);
      if (g && g.y > p.y + V.min) { edge = d; top = g.y; break; }
    }
    if (edge < 0) return false;
    // Something taller stands on it?
    if (!W.fits(p.x + f.x * (edge + 0.1), p.z + f.z * (edge + 0.1), 0.2, top + 0.05, top + 1.05)) return false;
    if (!W.fits(p.x, p.z, 0.2, p.y + 1.3, top + 1.25)) return false;
    // Look for ground beyond a thin obstacle first, then for room on top.
    for (let d = edge + 0.55; d <= edge + 1.5; d += 0.15) {
      const x = p.x + f.x * d, z = p.z + f.z * d;
      if (!W.fits(x, z, PLAYER.radius * 0.95, top - 0.35, top + 1.1)) continue;
      const g = W.ground(x, z, 0.2, top + 0.05);
      if (g && g.y < top - 0.3 && g.y > p.y - 1.4 && W.fits(x, z, PLAYER.radius * 0.95, g.y + PLAYER.stepUp, g.y + 1.25)) {
        this.startVault({ x, y: g.y, z }, top, true);
        return true;
      }
    }
    const x = p.x + f.x * (edge + 0.42), z = p.z + f.z * (edge + 0.42);
    if (W.fits(x, z, PLAYER.radius * 0.9, top + 0.1, top + 1.25)) { this.startVault({ x, y: top, z }, top, false); return true; }
    return false;
  }

  private startVault(to: V3, top: number, over: boolean): void {
    this.vault = { from: copy(this.pos), to, top, t: 0, dur: PLAYER.vault.time + (over ? 0.12 : 0.05) + clamp01(top - this.pos.y - 0.8) * 0.2, over };
    this.sprinting = false;
    this.spend(PLAYER.stamina.vault);
    this.g.emit({ type: 'vault', actor: 0, pos: copy(this.pos), noise: NOISE.vault });
  }

  private stepVault(dt: number): void {
    const v = this.vault!;
    v.t = Math.min(1, v.t + dt / v.dur);
    const k = v.t, h = smooth(k);
    this.pos.x = lerp(v.from.x, v.to.x, h); this.pos.z = lerp(v.from.z, v.to.z, h);
    const peak = v.top + (v.over ? 0.02 : 0);
    // Up during the first half, then down on the far side.
    this.pos.y = k < 0.5 ? lerp(v.from.y, peak, smooth(k * 2)) : lerp(peak, v.to.y, smooth(k * 2 - 1));
    if (k >= 1) {
      this.vault = null;
      const f = dirFrom(this.yaw, 0);
      this.body.vel = { x: f.x * 1.6, y: 0, z: f.z * 1.6 };
      this.body.grounded = true;
      if (!this.g.world.fits(this.pos.x, this.pos.z, PLAYER.radius * 0.9, this.pos.y + 0.5, this.pos.y + PLAYER.standHeight)) this.crouch = 1;
    }
  }

  private settleRecoil(dt: number): void {
    // Recoil arrives over a few frames so it reads as a push, not a jump.
    const k = 1 - Math.exp(-38 * dt);
    const up = this.pendUp * k, right = this.pendRight * k;
    this.pendUp -= up; this.pendRight -= right;
    this.pitch = clamp(this.pitch + up, -1.5, 1.5); this.yaw -= right;
    const w = this.hands.weapon;
    if (!w) return;
    this.climbUp += up * w.def.recoil.recover; this.climbRight += right * w.def.recoil.recover;
    if (this.hands.sinceShot > Math.min(0.16, 75 / w.def.rpm)) {
      const s = 1 - Math.exp(-w.def.recoil.recoverRate * dt);
      this.pitch -= this.climbUp * s; this.yaw += this.climbRight * s;
      this.climbUp -= this.climbUp * s; this.climbRight -= this.climbRight * s;
    }
  }

  private sway(dt: number): void {
    const w = this.hands.weapon;
    const tired = 1 - this.stamina / PLAYER.stamina.max;
    this.swayT += dt * (1 + tired * 0.9 + this.suppression * 1.4);
    const t = this.swayT;
    const amp = (w ? w.def.handling.sway : 1) * 0.17 * DEG * lerp(1, 0.55, this.crouch) * (1 + tired * 2.2 + this.suppression * 3.4 + clamp01(this.speed / 3.5) * 1.6)
      * lerp(0.6, 1, this.hands.ads);
    this.aimYaw = (Math.sin(t * 0.93) + Math.sin(t * 2.1 + 1.3) * 0.45) * amp;
    this.aimPitch = (Math.sin(t * 1.27 + 0.6) + Math.sin(t * 2.6) * 0.35) * amp;
  }

  private probeWall(dt: number): void {
    const w = this.hands.weapon;
    const reach = w ? (w.def.slot === 'sidearm' ? 0.55 : 0.82) : 0.5;
    const hit = this.g.world.raycast(this.eye(), dirFrom(this.yaw, this.pitch * 0.8), reach, MOVE);
    this.obstruction = damp(this.obstruction, hit ? clamp01(1 - (hit.t - 0.25) / (reach - 0.25)) : 0, 16, dt);
  }

  private fall(dt: number): void {
    this.sprinting = false;
    this.crouch = approach(this.crouch, 1, dt / 0.5);
    this.body.vel.x *= 1 - Math.min(1, dt * 6); this.body.vel.z *= 1 - Math.min(1, dt * 6);
    this.g.world.moveBody(this.body, dt, PLAYER.gravity, PLAYER.stepUp);
    this.hands.ads = approach(this.hands.ads, 0, dt * 6);
    this.syncPose();
  }

  // ---- HandHost -------------------------------------------------------------------------------------------------

  shoot(item: WeaponItem, spread: number): void {
    const from = this.eye(), dir = this.aimDir();
    this.g.fire(0, item.def, from, () => coneDir(dir, spread, this.rng.next(), this.rng.next()), dir);
  }
  kick(right: number, up: number): void { this.pendRight += right * DEG; this.pendUp += up * DEG; }
  mech(sound: MechSound, noise: number): void { this.g.emit({ type: 'mech', actor: 0, sound, weapon: this.hands.weapon?.def.id, pos: this.eye(), noise }); }
  notice(text: string): void { this.g.emit({ type: 'notice', text }); }
  canUse(kind: Supply): string | null {
    if (kind === 'food') return this.meal.left > 30 ? 'Not hungry yet' : null;
    if (kind === 'bandage') return this.bleeding ? null : 'Not bleeding';
    return this.health < PLAYER.health - 1 ? null : 'Health is full';
  }
  used(kind: Supply, id: ItemId): void {
    if (kind === 'food') { const f = ITEMS[id].food!; this.meal = { left: f.lasts, regen: f.regen, use: f.use }; this.notice('You feel stronger'); return; }
    const m = MEDICAL[id as keyof typeof MEDICAL];
    if (kind === 'bandage' || id === 'traumaKit') { if (this.bleeding) this.g.emit({ type: 'bleed', started: false }); this.bleeding = false; }
    if ('heal' in m) this.health = Math.min(PLAYER.health, this.health + m.heal);
    this.g.emit({ type: 'heal', item: kind });
  }
  spill(item: Item): void { this.g.drop(item); }

  // ---- Damage ---------------------------------------------------------------------------------------------------

  suppress(distance: number): void {
    if (distance < SUPPRESSION.radius) this.suppression = clamp01(this.suppression + SUPPRESSION.perMiss * (1 - distance / SUPPRESSION.radius * 0.5));
  }

  /** Applies damage after armour. Returns what was dealt and whether armour helped. */
  hurt(raw: number, zone: Zone, shotId: number, attacker: number, _dir: V3, distance: number): { dealt: number; armoured: boolean } {
    if (this.dead) return { dealt: 0, armoured: false };
    let dmg = raw, armoured = false;
    if (zone === 'torso' && this.vest > 0) {
      armoured = true; dmg *= 1 - ARMOUR.vest.absorb; this.vest = Math.max(0, this.vest - raw * ARMOUR.vest.wear);
    } else if (zone === 'head' && this.helmet > 0) {
      armoured = true; dmg *= 1 - ARMOUR.helmet.absorb; this.helmet = Math.max(0, this.helmet - raw * ARMOUR.helmet.wear);
    }
    if (shotId >= 0) {
      if (this.lastShot.id !== shotId) this.lastShot = { id: shotId, dealt: 0 };
      dmg = Math.min(dmg, PLAYER.maxShotDamage - this.lastShot.dealt);
      this.lastShot.dealt += dmg;
    }
    this.health -= dmg;
    this.recentDamage += dmg;
    this.sinceHurt = 0;
    this.suppression = clamp01(this.suppression + 0.25);
    if (!this.bleeding && shotId >= 0 && dmg >= BLEEDING.minDamage && this.rng.chance(BLEEDING.chance)) {
      this.bleeding = true;
      this.g.emit({ type: 'bleed', started: true });
    }
    if (this.health <= 0) this.die(attacker, null, zone, distance);
    return { dealt: dmg, armoured };
  }

  private die(attacker: number, _weapon: null, zone: Zone | null, distance: number): void {
    this.health = 0;
    this.dead = true;
    this.vault = null;
    this.g.emit({ type: 'playerDied', attacker, weapon: attacker > 0 ? this.g.weaponOf(attacker) : null, zone, distance });
  }

  /** Clear line from the eyes to a point, for interaction. */
  reaches(p: V3): boolean { return this.g.world.clear(this.eye(), p, BULLET); }
}
