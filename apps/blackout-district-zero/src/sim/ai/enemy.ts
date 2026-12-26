import {
  type V3, DEG, angleDelta, approach, clamp, clamp01, copy, damp, dirFrom, dist, dist2d, lerp, mad, pitchOf, smooth, sub, turnTowards, v3, yawOf,
} from '../../core/math.ts';
import { ARMOUR, NOISE, SUPPRESSION } from '../../data/balance.ts';
import { TIERS, type TierDef, type TierId } from '../../data/enemies.ts';
import { FACTIONS, type FactionDef } from '../../data/factions.ts';
import { WEAPONS, type WeaponDef, type WeaponId } from '../../data/weapons.ts';
import { SURFACES } from '../../data/surfaces.ts';
import { type Body, SIGHT } from '../collision.ts';
import type { Callout, Zone } from '../events.ts';
import type { GameSim } from '../game.ts';
import type { Machine } from '../machines.ts';
import type { ItemId } from '../../data/items.ts';
import { type Pose, rayCapsule } from '../hitbox.ts';
import { type CoverPick, findCover, findFlank, hiddenFrom, searchPoints } from './positions.ts';
import { glimpse, sightGain } from './senses.ts';
import type { Knowledge, Squad } from './squad.ts';

export type Awareness = 'unaware' | 'suspicious' | 'searching' | 'combat';
/** Somebody an enemy may fight: the player, or a member of another faction. */
export interface Foe { readonly id: number; readonly pos: V3; readonly pose: Pose; readonly speed: number; dead: boolean; eye(): V3 }
export type Task = 'push' | 'alarm' | 'radio' | 'patrol' | 'look' | 'sweep' | 'engage' | 'toCover' | 'inCover' | 'peek' | 'flank' | 'advance' | 'retreat' | 'hold';

export interface EnemySpawn { tier: TierId; pos: V3; yaw: number; route: V3[]; weapon?: WeaponId; name?: string }

export class Enemy {
  readonly id: number;
  readonly tier: TierDef;
  readonly squad: Squad;
  readonly faction: FactionDef;
  /** Who is being fought or was last noticed. */
  foe: Foe;
  /** A key or pass that can be taken from the body. */
  key: ItemId | null = null;
  /** Rounds in a full magazine or belt. */
  readonly full: number;
  readonly body: Body;
  readonly pose: Pose = { pos: v3(), yaw: 0, crouch: 0, lean: 0 };
  readonly def: WeaponDef;
  /** Seeded look and voice variation for the renderer and audio. */
  readonly look: number;
  rounds: number;
  mags: number;
  /** Set for officers. */
  readonly title: string | undefined;
  health: number;
  vest: number;
  helmet: number;
  dead = false;
  deadAt = 0;

  awareness: Awareness = 'unaware';
  task: Task = 'patrol';
  /** 0 calm to 1 certain. */
  alert = 0;
  /** True only while a line-of-sight test to the foe succeeds. */
  sees = false;
  known: Knowledge | null = null;
  suppression = 0;

  yaw: number;
  aimYaw: number;
  aimPitch = 0;
  /** 0 weapon lowered, 1 shouldered. */
  ready = 0;
  crouch = 0;
  stride = 0;
  flinch = 0;
  flinchDir: V3 = v3(0, 0, 1);
  flinchZone: Zone = 'torso';
  reloading = 0;
  reloadTotal = 1;
  sinceShot = 9;
  running = false;

  private g: GameSim;
  private route: V3[];
  private routeAt = 0;
  private wait = 0;
  private path: V3[] | null = null;
  private pathGoal: V3 | null = null;
  private pace = 0;
  private wantCrouch = false;
  private senseT: number;
  private seenPoint: V3 | null = null;
  private lastSeen = -99;
  private exposure = 0;
  private react = 0;
  private announced = false;
  private taskT = 0;
  private taskDur = 1;
  private decideT = 0;
  private cover: CoverPick | null = null;
  private peeks = 0;
  private points: V3[] = [];
  private lookFrom = 0;
  private stuckT = 0;
  private stuckPos: V3 = v3();
  private stuckCount = 0;
  private lost = false;
  private broke = false;
  private wary = 0;
  private burst = 0;
  private pause = 0;
  private cooldown = 0;
  private biasX = 0; private biasY = 0; private warning = false; private kick = 0;
  private wantFire = false;
  private suppressShots = 0;
  private hurtAt = -99;
  private seenBodies = new Set<number>();
  private lag = 0; private fightT = 0; private panel: Machine | null = null; private haste = false;

  constructor(g: GameSim, id: number, squad: Squad, spawn: EnemySpawn) {
    this.g = g; this.id = id; this.squad = squad; squad.members.push(this);
    const F = (this.faction = FACTIONS[squad.faction]), T = TIERS[spawn.tier], c = spawn.pos.y < -2 || !g.condition ? null : g.condition;
    this.tier = {
      ...T, weapons: F.weapons[spawn.tier], reaction: T.reaction * F.reaction, flank: Math.min(0.9, T.flank * F.flank), aggression: Math.min(1, T.aggression * F.aggression),
      helmetChance: T.helmetChance * F.helmet, hearing: T.hearing * (c?.hearing ?? 1), sight: { ...T.sight, range: T.sight.range * F.sight * (c?.sight ?? 1) },
    };
    this.foe = g.player;
    this.title = spawn.name;
    this.look = g.rng.next();
    this.def = WEAPONS[spawn.weapon ?? pickWeighted(this.tier.weapons, g.rng.next())];
    this.full = this.def.reload.type === 'magazine' ? this.tier.belt ?? this.def.capacity : this.def.capacity;
    this.rounds = this.full;
    this.mags = this.tier.spareMags;
    this.health = this.tier.health;
    this.vest = this.tier.vest;
    this.helmet = !spawn.name && g.rng.chance(this.tier.helmetChance) ? (this.tier.plate ? 110 : 60) : 0;
    this.body = { pos: copy(spawn.pos), vel: v3(), radius: 0.28, height: 1.75, grounded: true, surface: 'concrete' };
    this.yaw = this.aimYaw = spawn.yaw;
    this.route = spawn.route;
    this.senseT = g.rng.next() * 0.1;
    this.sync();
  }

  get pos(): V3 { return this.body.pos; }
  get speed(): number { return Math.hypot(this.body.vel.x, this.body.vel.z); }
  eye(): V3 { return { x: this.pos.x, y: this.pos.y + lerp(1.62, 1.1, this.pose.crouch), z: this.pos.z }; }
  gunPoint(): V3 { const f = dirFrom(this.aimYaw, 0); return { x: this.pos.x + f.x * 0.25, y: this.pos.y + lerp(1.5, 1.02, this.pose.crouch), z: this.pos.z + f.z * 0.25 }; }
  private get now(): number { return this.g.time; }

  private sync(): void { this.pose.pos = this.pos; this.pose.yaw = this.yaw; this.pose.crouch = smooth(this.crouch); }

  update(dt: number): void {
    if (this.dead) return;
    // Far from the action a patrol moves in coarse steps, which nobody can see.
    if (this.awareness === 'unaware') {
      const far = dist2d(this.pos, this.g.player.pos); this.lag += dt;
      if (far > 62 && this.lag < (far > 105 ? 0.28 : 0.11)) return;
      dt = this.lag;
    }
    this.lag = 0;
    this.suppression = Math.max(0, this.suppression - SUPPRESSION.enemyDecay * dt);
    this.flinch = Math.max(0, this.flinch - dt * 2.6);
    this.wary = Math.max(0, this.wary - dt * 0.02);
    this.sinceShot += dt;
    this.wantFire = false;
    this.senseT -= dt;
    if (this.senseT <= 0) {
      const step = dist(this.pos, this.g.player.pos) > 55 ? 0.3 : 0.1;
      this.senseT += step;
      this.perceive(step);
    }
    switch (this.awareness) {
      case 'unaware': this.patrol(dt); break;
      case 'suspicious': this.suspicious(dt); break;
      case 'searching': this.searching(dt); break;
      case 'combat': this.combat(dt); break;
    }
    this.steer(dt);
    this.aim(dt);
    this.shoot(dt);
    this.sync();
  }

  // ---- Senses ---------------------------------------------------------------------------------------------------

  private perceive(step: number): void {
    const p = this.g.player, fighting = this.awareness === 'combat', eye = this.eye(), rival = this.g.rivalNear(this);
    this.sees = false;
    if (p.dead && !rival) { this.alert = Math.max(0, this.alert - step * 0.3); return; }
    const look = fighting ? this.aimYaw : this.headYaw(), range = this.tier.sight.range * 1.35, cone = fighting ? 95 * DEG : this.tier.sight.halfAngle * DEG;
    const all = new Set<Foe>(fighting ? [this.foe, p] : [p]); if (rival) all.add(rival);
    let best: { foe: Foe; point: V3; score: number; d: number } | null = null;
    for (const t of all) {
      const d = dist(eye, t.pos);
      if (t.dead || d > range || (Math.abs(angleDelta(look, yawOf(sub(t.pos, eye)))) > cone && d > 2.2)) continue;
      const view = glimpse(this.g.world, eye, t.pose);
      if (!view.point) continue;
      // A torch gives its owner away, however dark it is.
      const torch = t === p && p.torch;
      const score = fighting ? 1 / (d + 4) * (t === this.foe ? 1.6 : 1) : sightGain(this.tier, { eye, lookYaw: look, target: t.pose, targetSpeed: t.speed, fraction: view.fraction, light: torch ? 1 : this.g.lightAt(t.pos) }) * (torch ? p.glare : 1);
      if (score > (best?.score ?? 0)) best = { foe: t, point: view.point, score, d };
    }
    if (best && fighting) { if (best.foe !== this.foe) { this.foe = best.foe; this.exposure = 0; } this.spot(best.point, step); }
    else if (best) {
      this.alert = Math.min(1, this.alert + best.score * (this.awareness === 'unaware' ? 1 : 1.8) * (1 + this.wary) * step);
      if (this.alert >= 1) { this.foe = best.foe; this.spot(best.point, step); this.enterCombat(); }
      else if (this.alert > 0.4) this.notice(best.foe.pos, 1.5 + best.d * 0.06, 0.5);
      return;
    }
    if (this.sees) return;
    this.exposure = Math.max(0, this.exposure - step * 0.8);
    if (this.awareness !== 'combat') this.alert = Math.max(this.awareness === 'searching' ? 0.3 : 0, this.alert - step * 0.16);
    if (this.awareness !== 'combat') this.lookForBodies(eye);
  }

  private spot(point: V3, step: number): void {
    this.sees = true;
    this.seenPoint = point;
    this.lastSeen = this.now;
    this.exposure += step;
    this.lost = false;
    this.known = { pos: copy(this.foe.pos), time: this.now, error: 0, seen: true, who: this.foe };
  }

  private lookForBodies(eye: V3): void {
    for (const e of this.g.enemies) {
      if (!e.dead || e.faction !== this.faction || this.seenBodies.has(e.id) || dist(e.pos, eye) > 15) continue;
      if (Math.abs(angleDelta(this.headYaw(), yawOf(sub(e.pos, eye)))) > this.tier.sight.halfAngle * DEG) continue;
      if (!this.g.world.clear(eye, { x: e.pos.x, y: e.pos.y + 0.3, z: e.pos.z }, SIGHT)) continue;
      this.seenBodies.add(e.id);
      this.say('body');
      this.wary = 1;
      this.investigate({ pos: copy(e.pos), time: this.now, error: 6, seen: false });
    }
  }

  /** Called by the game for anything audible. `loud` is 0 at the edge of hearing and 1 at the source. */
  hear(source: V3, loud: number, kind: 'gunfire' | 'step' | 'other', walls: number): void {
    if (this.dead) return;
    const d = dist(source, this.pos);
    const error = Math.min(9, d * (kind === 'gunfire' ? 0.1 : 0.16) * (1 + walls * 0.35) + 0.5);
    const r = this.g.rng, a = r.next() * Math.PI * 2, k = Math.sqrt(r.next()) * error;
    const guess = { x: source.x + Math.cos(a) * k, y: source.y, z: source.z + Math.sin(a) * k };
    if (this.awareness === 'combat') {
      if (!this.sees && (!this.known || this.now - this.known.time > 1.2)) this.known = { pos: guess, time: this.now, error, seen: false };
      return;
    }
    if (kind === 'gunfire' && d > 18 && !this.g.answers(this.squad)) { this.wary = 1; return; }
    if (kind === 'gunfire') { this.wary = 1; this.investigate({ pos: guess, time: this.now, error, seen: false }); return; }
    this.alert = Math.min(0.85, this.alert + 0.22 + loud * 0.4);
    if (this.awareness === 'searching') {
      this.known = { pos: guess, time: this.now, error, seen: false };
      if (!this.points.length || dist2d(this.points[0], guess) > 3) { this.points.unshift(guess); this.pathGoal = null; }
    } else if (this.awareness === 'suspicious' && this.taskT > 0.6) this.investigate({ pos: guess, time: this.now, error, seen: false });
    else this.notice(guess, error, loud);
  }

  /** A callout from an ally close enough to hear. */
  listen(line: Callout, info: Knowledge | null, from: Enemy): void {
    if (this.dead || !info) return;
    if (from.squad !== this.squad && dist(from.pos, this.pos) > 14 && !this.g.answers(this.squad)) { this.wary = 1; return; }
    if (line === 'contact' || line === 'covering' || line === 'flanking' || line === 'advancing') {
      if (this.sees) return;
      if (!this.known || this.known.time < info.time) this.known = { ...info, pos: copy(info.pos), error: Math.max(info.error, 1.5), seen: false };
      if (info.who && !info.who.dead) this.foe = info.who;
      if (this.awareness !== 'combat') { this.lastSeen = this.now; this.enterCombat(); }
    } else if ((line === 'searching' || line === 'body' || line === 'lost' || line === 'hit') && (this.awareness === 'unaware' || this.awareness === 'suspicious')) {
      this.investigate({ ...info, pos: copy(line === 'hit' ? from.pos : info.pos), error: 5, seen: false });
    }
  }

  /** Told where to go by radio. */
  summon(pos: V3): void { this.haste = true; this.wary = 1; this.investigate({ pos: copy(pos), time: this.now, error: 5, seen: false }); this.wait = this.g.rng.range(0, 1.2); }

  suppress(distance: number, by = 0): void {
    if (distance < SUPPRESSION.enemyRadius) this.suppression = clamp01(this.suppression + SUPPRESSION.enemyPerMiss);
    if (this.awareness === 'unaware' || this.awareness === 'suspicious') {
      const p = this.g.foeOf(by).pos, e = dist(p, this.pos) * 0.18;
      this.investigate({ pos: { x: p.x + this.g.rng.range(-e, e), y: p.y, z: p.z + this.g.rng.range(-e, e) }, time: this.now, error: e, seen: false });
    }
  }

  /** Where the head points when nobody is being tracked: follows the body with a slow scan. */
  private headYaw(): number {
    if (this.awareness === 'unaware' && this.speed > 0.4) return this.yaw + Math.sin(this.now * 0.9 + this.id * 2) * 0.35;
    return this.aimYaw;
  }

  // ---- Awareness changes ----------------------------------------------------------------------------------------

  private notice(pos: V3, error: number, loud: number): void {
    this.known = { pos: copy(pos), time: this.now, error, seen: false };
    if (this.awareness !== 'unaware') return;
    this.awareness = 'suspicious';
    this.setTask('look', this.g.rng.range(1.8, 3) + (1 - loud));
    this.stop();
    this.say('suspicious');
  }

  private investigate(k: Knowledge): void {
    this.known = k;
    const fresh = this.awareness !== 'searching';
    this.awareness = 'searching';
    this.alert = Math.max(this.alert, 0.5);
    this.points = [copy(k.pos), ...searchPoints(this.g.world, this.g.nav, this.g.rng, k.pos, this.pos, 12, 3)];
    this.pathGoal = null;
    this.setTask('sweep', 0);
    this.wait = fresh ? this.g.rng.range(0.3, this.tier.reaction) : 0;
    if (fresh) this.say('searching');
  }

  private enterCombat(): void {
    if (this.awareness === 'combat') return;
    const calm = this.awareness === 'unaware' || this.awareness === 'suspicious';
    this.awareness = 'combat';
    this.alert = 1;
    this.react = this.tier.reaction * this.g.rng.range(0.8, 1.25) * (calm ? 1 : 0.55);
    this.announced = false;
    this.lost = false;
    this.haste = false; this.fightT = 0; this.panel = null;
    this.peeks = 0;
    this.exposure = 0;
    this.cover = null;
    this.setTask(this.tier.plate ? 'push' : 'engage', this.g.rng.range(0.8, 1.8));
    this.stop();
  }

  private calmDown(): void {
    this.awareness = 'unaware';
    this.alert = 0;
    this.wary = 0.6; this.haste = false; this.foe = this.g.player;
    this.known = null;
    this.setTask('patrol', 0);
    this.say('giveUp');
  }

  private setTask(task: Task, dur: number): void { this.task = task; this.taskT = 0; this.taskDur = dur; }

  private say(line: Callout): void { this.g.callout(this, line, this.known); }

  // ---- Calm behaviour -------------------------------------------------------------------------------------------

  private patrol(dt: number): void {
    this.wantCrouch = false;
    if (this.wait > 0) {
      this.wait -= dt;
      this.stop();
      this.aimYaw = this.lookFrom + Math.sin(this.now * 0.6 + this.id) * 0.9;
      return;
    }
    if (!this.route.length) { this.wait = 4; this.lookFrom = this.yaw; return; }
    const goal = this.route[this.routeAt];
    if (this.goTo(goal, this.tier.walk)) {
      this.routeAt = (this.routeAt + 1) % this.route.length;
      this.wait = this.g.rng.range(...this.faction.linger);
      this.lookFrom = this.yaw;
      this.pathGoal = null;
      if (this.g.rng.chance(0.3) && dist2d(this.pos, this.g.player.pos) < 45) this.say('chatter');
    }
  }

  private suspicious(dt: number): void {
    this.taskT += dt;
    this.wantCrouch = false;
    this.stop();
    if (this.taskT < this.taskDur) return;
    // Louder or repeated signs are worth a walk.
    if (this.alert > 0.45 || this.g.rng.chance(0.45)) { if (this.known) this.investigate(this.known); return; }
    this.awareness = 'unaware';
    this.known = null;
    this.setTask('patrol', 0);
    this.say('nothing');
  }

  private searching(dt: number): void {
    this.taskT += dt;
    this.wantCrouch = false;
    if (this.wait > 0) {
      this.wait -= dt;
      this.stop();
      this.aimYaw = this.lookFrom + Math.sin((this.wait + this.id) * 2.1) * 1.3;
      return;
    }
    if (!this.points.length || this.taskT > (this.haste ? 90 : 45)) { this.calmDown(); return; }
    if (this.haste && dist2d(this.points[0], this.pos) < 16) this.haste = false;
    if (this.goTo(this.points[0], this.haste ? this.tier.run * 0.92 : Math.min(this.tier.run, this.wary > 0.5 ? 2.3 : 1.7)) || this.stuckCount > 3) {
      this.points.shift();
      this.pathGoal = null;
      this.stuckCount = 0;
      this.wait = this.g.rng.range(1.2, 2.4);
      this.lookFrom = this.aimYaw;
    }
  }

  // ---- Combat ---------------------------------------------------------------------------------------------------

  private threatEye(): V3 {
    const k = this.known!;
    return this.sees ? this.foe.eye() : { x: k.pos.x, y: k.pos.y + 1.5, z: k.pos.z };
  }

  private combat(dt: number): void {
    if (!this.known) { this.calmDown(); return; }
    if (this.foe.dead) {
      this.stop(); this.wantCrouch = false;
      if (this.foe.id > 0 && !this.g.player.dead) { if (this.now - this.lastSeen > 1.2) { const at = copy(this.foe.pos); this.foe = this.g.player; this.investigate({ pos: at, time: this.now, error: 6, seen: false }); } }
      else if (this.now - this.lastSeen > 5) this.calmDown();
      return;
    }
    if (this.react > 0) {
      this.react -= dt;
      this.stop();
      return;
    }
    if (!this.announced) {
      this.announced = true;
      if (this.sees) this.say('contact');
    }
    this.taskT += dt;
    this.decideT -= dt;
    this.fightT += dt;
    const unseen = this.now - this.lastSeen;
    if (!this.lost && unseen > 5) { this.lost = true; this.say('lost'); }
    if (this.rounds <= 0 && this.reloading <= 0) this.reload();
    if (!this.broke && this.health < this.tier.retreatBelow) { this.retreat(); }

    if (this.mayCall()) this.beginCall();
    switch (this.task) {
      case 'push': this.push(unseen); break;
      case 'alarm': this.toPanel(); break;
      case 'radio': this.onRadio(); break;
      case 'engage': if (this.tier.plate) this.push(unseen); else this.engage(unseen); break;
      case 'toCover': case 'advance': case 'retreat': this.runToCover(unseen); break;
      case 'inCover': this.inCover(unseen); break;
      case 'peek': this.peek(unseen); break;
      case 'flank': this.flank(unseen); break;
      default: this.hold(unseen); break;
    }
  }

  // Calling for help: a run to an alarm panel when one is near, otherwise a radio call from where he stands. Both take time and can be stopped.

  private mayCall(): boolean {
    const q = this.squad;
    return q.caller === this && this.fightT > 5 && this.foe.id === 0 && this.now > q.nextCall && q.calls < 2 && this.task !== 'alarm' && this.task !== 'radio' && this.reloading <= 0 && !this.broke && this.suppression < 0.5
      && this.now - this.hurtAt > 1.5 && this.g.response.left(q) > 0 && (this.task === 'inCover' || this.now - this.lastSeen > 1 || this.fightT > 9);
  }
  private beginCall(): void {
    this.squad.calls++; this.stop();
    const panel = this.g.response.panelNear(this.pos, 34);
    if (panel) { this.panel = panel; this.pathGoal = null; this.stuckCount = 0; this.setTask('alarm', 16); this.say('alarm'); return; }
    this.setTask('radio', 4.2); this.say('radio'); this.g.emit({ type: 'alarm', phase: 'calling', how: 'radio', pos: this.eye() });
  }
  private endCall(done: boolean, how: 'radio' | 'panel'): void {
    this.panel = null; this.squad.nextCall = this.now + 14;
    if (done) this.g.response.raise(this.squad, this.known!.pos, how, this.pos); else this.g.emit({ type: 'alarm', phase: 'stopped', how, pos: this.eye() });
    this.setTask('engage', 1.2);
  }
  private toPanel(): void {
    const m = this.panel!; this.wantCrouch = false;
    if (m.lamp !== 'green' || this.taskT > this.taskDur || this.stuckCount > 3) { this.stuckCount = 0; this.endCall(false, 'panel'); return; }
    const front = { x: m.pos.x - Math.sin(m.yaw) * 0.55, y: m.pos.y - 1.35, z: m.pos.z - Math.cos(m.yaw) * 0.55 };
    if (this.goTo(front, this.tier.run)) { this.stop(); if (this.taskDur < 90) { this.setTask('alarm', 99); this.g.emit({ type: 'alarm', phase: 'calling', how: 'panel', pos: this.eye() }); } if (this.taskT > 1.8) this.endCall(true, 'panel'); }
  }
  private onRadio(): void {
    this.stop(); this.wantCrouch = true;
    if (this.taskT > 0.3 && (this.now - this.hurtAt < 0.3 || this.suppression > 0.8)) { this.endCall(false, 'radio'); return; }
    if (this.taskT > this.taskDur) this.endCall(true, 'radio');
  }

  /** Heavies do not hide. They walk at the last known position and keep firing at it. */
  private push(unseen: number): void {
    if (this.task !== 'push') this.setTask('push', 0);
    this.wantCrouch = false; this.wantFire = this.reloading <= 0;
    if (unseen > 10) { this.beginHunt(); return; }
    if (!this.sees && this.suppressShots <= 0 && unseen < 6 && this.pause <= 0 && this.known!.error < 5) { this.suppressShots = this.g.rng.int(5, 10); if (this.g.rng.chance(0.4)) this.say('pushing'); }
    const near = dist2d(this.pos, this.known!.pos), close = this.def.kind === 'shotgun' ? 5 : 9;
    if (this.reloading > 0 || (this.sees && near < close) || near < 1.5) { this.stop(); return; }
    if (this.goTo(this.known!.pos, this.tier.run * (this.sees ? 0.8 : 1)) || this.stuckCount > 3) { this.stuckCount = 0; this.stop(); if (unseen > 3) this.beginHunt(); }
  }

  private ideal(): number { return this.def.kind === 'shotgun' ? 8 : this.def.kind === 'rifle' ? 20 : 14; }

  /** Picks cover and starts moving there. Falls back to fighting from here. */
  private seekCover(kind: 'toCover' | 'advance' | 'retreat'): boolean {
    const eye = this.threatEye();
    const taken = this.g.enemies.filter((e) => e !== this && !e.dead && e.cover && e.awareness === 'combat').map((e) => e.cover!.hide);
    const d = dist2d(this.pos, eye);
    const pick = findCover(this.g.world, this.g.nav, this.g.rng, this.pos, eye, taken, {
      maxMove: kind === 'retreat' ? 24 : kind === 'advance' ? 17 : 13,
      minThreat: this.def.kind === 'shotgun' ? 4 : 6,
      idealThreat: kind === 'retreat' ? d + 12 : kind === 'advance' ? Math.max(6, Math.min(d - 6, this.ideal())) : Math.max(d * 0.95, this.ideal() * 0.7),
      awayFrom: kind === 'retreat', closer: kind === 'advance' ? 3 : undefined,
    });
    if (!pick) return false;
    this.cover = pick;
    this.pathGoal = null;
    this.setTask(kind, 8);
    return true;
  }

  private retreat(): void {
    this.broke = true;
    this.say('retreat');
    if (!this.seekCover('retreat')) this.seekCover('toCover');
  }

  private engage(unseen: number): void {
    this.wantFire = true;
    this.stop();
    // Drop to a knee at range, stay mobile up close.
    this.wantCrouch = this.sees && dist(this.pos, this.foe.pos) > 13 && this.id % 2 === 0;
    const pressed = this.suppression > 0.35 || this.now - this.hurtAt < 0.5 || this.reloading > 0;
    if (this.decideT > 0) return;
    if (pressed || this.taskT > this.taskDur || unseen > 0.8) {
      this.decideT = 0.5;
      if (this.reloading > 0 && unseen > 0.8) { this.wantCrouch = true; return; }
      this.next(unseen);
    }
  }

  /** Chooses what to do after a spell of shooting or losing sight. */
  private next(unseen: number): void {
    const t = this.tier, r = this.g.rng;
    if (this.mags <= 0 && this.rounds <= 0) { if (!this.seekCover('retreat')) this.setTask('hold', 4); return; }
    if (unseen > 9) { this.beginHunt(); return; }
    const allies = this.squad.alive().filter((e) => e !== this && e.awareness === 'combat');
    const canFlank = (!this.squad.flanker || this.squad.flanker.dead || this.squad.flanker.task !== 'flank') && !this.broke;
    if (canFlank && allies.length > 0 && this.suppression < 0.4 && r.chance(t.flank * (unseen > 1.5 ? 0.9 : 0.4)) && this.startFlank(allies[0])) return;
    const a = this.squad.advancer, canAdvance = !this.broke && (!a || a === this || a.dead || a.task !== 'advance');
    if (unseen > 1.5 && canAdvance && r.chance(0.35 + t.aggression * 0.6) && this.seekCover('advance')) {
      this.squad.advancer = this;
      if (allies.length) { this.say('advancing'); this.askForCover(allies); }
      return;
    }
    if (this.seekCover('toCover')) return;
    this.setTask('engage', r.range(1, 2.2));
    this.sidestep();
  }

  /** A squadmate in cover keeps the target's head down while this one moves. */
  private askForCover(allies: Enemy[]): void {
    const mate = allies.find((e) => e.task === 'inCover' && e.rounds >= 4 && e.reloading <= 0 && e.suppression < 0.5 && e.known && e.known.error < 4);
    if (!mate) return;
    mate.setTask('peek', this.g.rng.range(2, 3));
    mate.suppressShots = this.g.rng.int(4, 8);
  }

  private sidestep(): void {
    const around = this.g.nav.within(this.pos, 4, 2);
    const eye = this.threatEye();
    for (let i = 0; i < 10 && around.length; i++) {
      const p = this.g.nav.pos(this.g.rng.pick(around));
      if (dist2d(p, this.pos) > 1.8 && this.g.world.clear({ x: p.x, y: p.y + 1.5, z: p.z }, eye, SIGHT)) {
        this.cover = { hide: p, peek: p, low: false };
        this.pathGoal = null;
        this.setTask('peek', this.g.rng.range(1.8, 3));
        return;
      }
    }
  }

  private startFlank(ally: Enemy): boolean {
    const spot = findFlank(this.g.world, this.g.nav, this.g.rng, this.pos, this.known!.pos, ally.pos);
    if (!spot) return false;
    // Paths through the target's view cost extra, checked on a coarse grid to stay cheap.
    const eye = this.threatEye(), cache = new Map<number, number>();
    const nav = this.g.nav;
    const path = this.g.path(this.pos, spot, (n) => {
      const key = Math.floor(nav.x[n] / 2) * 4096 + Math.floor(nav.z[n] / 2) + Math.round(nav.y[n]) * 1e7;
      let c = cache.get(key);
      if (c === undefined) {
        c = this.g.world.clear({ x: nav.x[n], y: nav.y[n] + 1.4, z: nav.z[n] }, eye, SIGHT) ? 0.9 : 0;
        cache.set(key, c);
      }
      return c;
    });
    if (!path) return false;
    this.squad.flanker = this;
    this.path = path;
    this.pathGoal = spot;
    this.cover = { hide: spot, peek: spot, low: false };
    this.setTask('flank', 14);
    this.say('flanking');
    return true;
  }

  private flank(unseen: number): void {
    this.wantCrouch = false;
    if (this.goTo(this.cover!.hide, this.tier.run) || this.taskT > this.taskDur || this.stuckCount > 3) {
      this.setTask('engage', this.g.rng.range(1.5, 2.6));
      return;
    }
    // Caught in the open by the target: fight from here.
    if (this.sees && unseen < 0.2 && dist(this.pos, this.foe.pos) < 11) this.setTask('engage', this.g.rng.range(1, 2));
  }

  private runToCover(unseen: number): void {
    const near = dist2d(this.pos, this.cover!.hide) < 2.2;
    const walk = this.task === 'advance' && this.sees;
    this.wantCrouch = false;
    this.wantFire = (near || walk) && this.sees;
    if (this.goTo(this.cover!.hide, walk ? 2.4 : this.tier.run)) {
      this.setTask('inCover', this.g.rng.range(0.7, 1.9) + this.suppression * 1.5 + (this.broke ? 1.5 : 0));
      return;
    }
    if (this.taskT > this.taskDur || this.stuckCount > 3) { this.stuckCount = 0; this.setTask('engage', 1.5); }
    else if (this.task === 'advance' && unseen < 0.1 && this.taskT > 1.4 && dist(this.pos, this.foe.pos) < 8) this.setTask('engage', 1.2);
  }

  private inCover(unseen: number): void {
    this.stop();
    this.wantCrouch = true;
    if (this.rounds < this.full * 0.45 && this.reloading <= 0) this.reload();
    // Spotted while hiding: the cover no longer works.
    if (this.sees && this.taskT > 0.35 && !hiddenFrom(this.g.world, this.pos, this.threatEye())) {
      this.wantFire = true;
      if (this.taskT > 0.9 && this.decideT <= 0) { this.decideT = 1; if (!this.seekCover('toCover')) this.setTask('engage', 1.5); }
      return;
    }
    if (this.taskT < this.taskDur || this.reloading > 0) return;
    if (this.suppression > 0.55 && this.taskT < this.taskDur + 2.5) { if (this.g.rng.chance(0.01)) this.say('suppressed'); return; }
    if (this.rounds <= 0) { if (this.taskT > 14) this.beginHunt(); return; }
    if (unseen > 11) { this.beginHunt(); return; }
    if (this.peeks >= 3 || (unseen > 2.5 && this.peeks >= 1)) { this.peeks = 0; this.next(unseen); if (this.task !== 'inCover') return; }
    this.peeks++;
    this.setTask('peek', this.g.rng.range(1.5, 2.8));
    // Fire at the last known position now and then to keep the player down.
    if (unseen > 0.5 && unseen < 6 && this.known!.error < 3 && this.g.rng.chance(0.4 + this.tier.aggression * 0.4)) {
      this.suppressShots = this.g.rng.int(3, 7);
      this.say('covering');
    }
  }

  private peek(unseen: number): void {
    const c = this.cover;
    this.wantCrouch = false;
    this.wantFire = true;
    const there = !c || this.goTo(c.peek, 2.6);
    if (there) this.stop();
    const pressed = this.suppression > 0.6 || (this.now - this.hurtAt < 0.4 && this.taskT > 0.3);
    if (pressed || this.taskT > this.taskDur || this.rounds <= 0 || this.stuckCount > 3) {
      this.suppressShots = 0;
      this.stuckCount = 0;
      if (c && dist2d(c.hide, this.pos) < 5 && !this.g.world.clear({ x: c.hide.x, y: c.hide.y + 0.9, z: c.hide.z }, this.threatEye(), SIGHT)) {
        this.pathGoal = null;
        this.setTask('toCover', 3);
      } else this.next(unseen);
    }
  }

  private hold(unseen: number): void {
    this.stop();
    this.wantCrouch = true;
    this.wantFire = this.sees;
    if (this.taskT > this.taskDur) { if (unseen > 6) this.beginHunt(); else this.next(unseen); }
  }

  /** Sight is long gone: go and look at the last known position. */
  private beginHunt(): void {
    const k = this.known!;
    this.awareness = 'searching';
    this.alert = 0.6;
    this.wary = 1;
    this.cover = null;
    this.points = [copy(k.pos), ...searchPoints(this.g.world, this.g.nav, this.g.rng, k.pos, this.pos, 15, 4)];
    if (this.squad.flanker === this) this.squad.flanker = null;
    // Spread out: only the first goes straight there.
    if (this.squad.alive().some((e) => e !== this && e.awareness === 'searching')) this.points.push(this.points.shift()!);
    this.pathGoal = null;
    this.setTask('sweep', 0);
    this.wait = this.g.rng.range(0.4, 1.8);
    this.lookFrom = this.aimYaw;
    this.say('searching');
  }

  // ---- Movement -------------------------------------------------------------------------------------------------

  private stop(): void { this.pace = 0; }

  /** Walks towards a point. Returns true on arrival. */
  private goTo(goal: V3, pace: number): boolean {
    if (dist2d(this.pos, goal) < 0.4 && Math.abs(this.pos.y - goal.y) < 1) { this.path = null; this.pathGoal = null; return true; }
    if (!this.pathGoal || dist(this.pathGoal, goal) > 0.6 || !this.path) {
      if (!this.g.mayPath()) { this.stop(); return false; }
      this.path = this.g.path(this.pos, goal);
      this.pathGoal = copy(goal);
      if (!this.path) { this.stuckCount += 2; this.pathGoal = null; this.stop(); return false; }
    }
    if (!this.path.length) return true;
    this.pace = pace;
    return false;
  }

  private steer(dt: number): void {
    const b = this.body;
    let tx = 0, tz = 0;
    this.running = false;
    if (this.pace > 0 && this.path && this.path.length) {
      const next = this.path[0];
      const d = dist2d(this.pos, next);
      if (d < (this.path.length > 1 ? 0.35 : 0.2)) this.path.shift();
      const stagger = 1 - clamp01(this.flinch * 1.2) * 0.75;
      const slow = this.crouch > 0.5 ? 0.5 : 1;
      const s = this.pace * stagger * slow * (this.path.length <= 1 ? clamp(d / 0.6, 0.35, 1) : 1);
      if (d > 1e-3) { tx = ((next.x - this.pos.x) / d) * s; tz = ((next.z - this.pos.z) / d) * s; }
      this.running = this.pace > 3 && stagger > 0.6;
      this.g.openDoorsNear(this.pos, { x: tx, y: 0, z: tz });
      this.stuckT += dt;
      if (this.stuckT > 0.9) {
        if (dist(this.pos, this.stuckPos) < 0.2) { this.stuckCount++; this.path = null; this.pathGoal = null; } else this.stuckCount = 0;
        this.stuckT = 0; this.stuckPos = copy(this.pos);
      }
    } else { this.stuckT = 0; this.stuckPos = copy(this.pos); }
    for (const e of this.g.enemies) {
      if (e === this || e.dead) continue;
      const dx = this.pos.x - e.pos.x, dz = this.pos.z - e.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.85 && d > 1e-3 && Math.abs(this.pos.y - e.pos.y) < 1.5) { const k = (0.85 - d) * 3.2; tx += (dx / d) * k; tz += (dz / d) * k; }
    }
    const rate = 1 - Math.exp(-11 * dt);
    b.vel.x += (tx - b.vel.x) * rate; b.vel.z += (tz - b.vel.z) * rate;
    this.crouch = approach(this.crouch, this.wantCrouch ? 1 : 0, dt / 0.32);
    b.height = lerp(1.75, 1.25, this.crouch);
    const x = this.pos.x, z = this.pos.z;
    this.g.world.moveBody(b, dt, 17, 0.44);
    const moved = Math.hypot(this.pos.x - x, this.pos.z - z);
    const before = Math.floor(this.stride);
    const v = moved / Math.max(dt, 1e-5);
    if (v > 0.25) this.stride += moved / (0.58 + v * 0.2);
    if (Math.floor(this.stride) !== before) {
      this.g.emit({ type: 'step', actor: this.id, pos: copy(this.pos), surface: b.surface, loudness: clamp01((v > 3 ? 0.9 : 0.45) * SURFACES[b.surface].stepNoise) });
    }
  }

  // ---- Aiming and shooting --------------------------------------------------------------------------------------

  private aim(dt: number): void {
    const moving = this.pace > 0 && this.speed > 0.3;
    const travel = moving ? yawOf(this.body.vel) : this.yaw;
    let pitch = 0;
    const fighting = this.awareness === 'combat' && this.known;
    if (fighting || (this.awareness === 'suspicious' && this.known)) {
      const p = this.sees && this.seenPoint ? this.seenPoint : { x: this.known!.pos.x, y: this.known!.pos.y + 1.25, z: this.known!.pos.z };
      const to = sub(p, this.gunPoint());
      const yaw = this.running ? travel : yawOf(to);
      pitch = this.running ? -0.35 : pitchOf(to);
      this.aimYaw = turnTowards(this.aimYaw, yaw, this.tier.turn * (this.sees ? 1.25 : 0.9) * dt * (1 - this.flinch * 0.6));
    } else if (moving) this.aimYaw = turnTowards(this.aimYaw, travel, this.tier.turn * 0.7 * dt);
    this.aimPitch = damp(this.aimPitch, clamp(pitch, -1, 1), 9, dt);
    // The body follows the aim, or the direction of travel when running.
    const face = this.running ? travel : this.aimYaw;
    this.yaw = turnTowards(this.yaw, face, this.tier.turn * 1.3 * dt);
    const want = this.task === 'radio' || (this.task === 'alarm' && !this.running) ? 0.2 : this.awareness === 'combat' ? (this.running ? 0.35 : 1) : this.awareness === 'searching' ? 0.8 : this.awareness === 'suspicious' ? 0.55 : 0;
    this.ready = damp(this.ready, want, 7, dt);
  }

  private reload(): void {
    if (this.mags <= 0 || this.reloading > 0) return;
    const r = this.def.reload;
    this.reloadTotal = this.reloading = r.type === 'magazine' ? (this.rounds > 0 ? r.tactical.dur : r.empty.dur) * (this.tier.belt ? 1.9 : 1.15) : 3.2;
    this.burst = 0;
    this.say('reloading');
    this.g.emit({ type: 'mech', actor: this.id, sound: 'magOut', weapon: this.def.id, pos: this.gunPoint() });
  }

  private friendInLine(from: V3, dir: V3, range: number): boolean {
    for (const e of this.g.enemies) {
      if (e === this || e.dead || e.faction !== this.faction) continue;
      const a = { x: e.pos.x, y: e.pos.y + 0.3, z: e.pos.z }, c = { x: e.pos.x, y: e.pos.y + 1.7, z: e.pos.z };
      if (rayCapsule(from, dir, a, c, 0.45, range) !== Infinity) return true;
    }
    return false;
  }

  private shoot(dt: number): void {
    this.cooldown -= dt;
    this.pause -= dt;
    this.kick = Math.max(0, this.kick - dt * 7);
    if (this.reloading > 0) {
      this.reloading -= dt;
      if (this.reloading <= 0) {
        this.mags--; this.rounds = this.full;
        this.g.emit({ type: 'mech', actor: this.id, sound: 'magIn', weapon: this.def.id, pos: this.gunPoint() });
      }
      return;
    }
    const target = this.sees ? this.seenPoint : this.suppressShots > 0 && this.known ? { x: this.known.pos.x, y: this.known.pos.y + 1.15, z: this.known.pos.z } : null;
    if (!this.wantFire || !target || this.rounds <= 0 || this.react > 0 || this.running || this.flinch > 0.65) { this.burst = 0; return; }
    const from = this.gunPoint(), to = sub(target, from), range = dist(target, from);
    const off = Math.hypot(angleDelta(this.aimYaw, yawOf(to)), this.aimPitch - pitchOf(to));
    if (off > (range < 5 ? 0.35 : 0.13)) return;
    if (this.burst <= 0) {
      if (this.pause > 0) return;
      if (this.foe === this.g.player && !this.g.mayFire(this)) { this.pause = 0.3; return; }
      this.newBurst(range);
    }
    if (this.cooldown > 0) return;
    const aimDir = dirFrom(yawOf(to), pitchOf(to));
    if (this.friendInLine(from, aimDir, range)) { this.pause = 0.35; this.burst = 0; return; }

    // Error shrinks the longer the target stays exposed.
    const t = this.tier.aim;
    let cone = t.settled + (t.start - t.settled) * Math.exp(-this.exposure / t.settle);
    cone += Math.min(1.6, this.foe.speed * 0.26) + this.speed * 0.5 + this.suppression * 2.4 + this.flinch * 5 + this.kick;
    if (!(this.foe === this.g.player ? this.g.mayAim(this) : this.squad.requestToken(this, this.now))) cone *= 1.9;
    if (!this.sees) cone += 1.6;
    const r = this.g.rng;
    let ex = (this.biasX * 0.62 + r.gauss() * 0.4) * cone, ey = (this.biasY * 0.5 + r.gauss() * 0.35) * cone;
    if (this.warning) {
      // A deliberate miss close enough to hear.
      const miss = Math.atan2(r.range(0.75, 1.25), range) / DEG;
      ex = Math.sign(this.biasX || 1) * miss + r.gauss() * 0.2; ey = Math.abs(ey) * 0.3;
    }
    const dir = dirFrom(yawOf(to) + ex * DEG, pitchOf(to) + ey * DEG);
    this.g.fire(this.id, this.def, from, () => this.def.pellets > 1 ? jitter(dir, this.def.spread.pellet, r.gauss(), r.gauss()) : dir, dir);
    this.sinceShot = 0;
    this.rounds--;
    if (this.suppressShots > 0 && !this.sees) this.suppressShots--;
    this.squad.lastFired = this.now;
    this.kick = Math.min(1.5, this.kick + 0.28);
    this.cooldown = this.def.modes[0] === 'auto' ? 60 / this.def.rpm : this.def.kind === 'shotgun' ? 0.95 : r.range(0.22, 0.38);
    if (--this.burst <= 0) { this.pause = r.range(...this.tier.pause) * lerp(0.8, 1.5, clamp01(range / 40)); this.warning = false; }
  }

  private newBurst(range: number): void {
    const r = this.g.rng, [a, b] = this.tier.burst;
    this.burst = this.def.kind === 'shotgun' ? 1 : r.int(a, b) + (range < 9 ? 3 : 0);
    this.biasX = clamp(r.gauss(), -1.8, 1.8);
    this.biasY = clamp(r.gauss(), -1.5, 1.5);
    this.warning = this.now - this.squad.lastFired > 12;
    this.squad.lastFired = this.now;
  }

  // ---- Damage ---------------------------------------------------------------------------------------------------

  /** Returns damage dealt after armour. */
  hurt(raw: number, zone: Zone, dir: V3, by: Foe = this.g.player): { dealt: number; armoured: boolean } {
    let dmg = raw, armoured = false; const P = this.tier.plate, f = dirFrom(this.yaw, 0), behind = dir.x * f.x + dir.z * f.z > 0.1;
    if (P && zone === 'limb') dmg *= P.limb;
    else if (P && zone === 'torso' && behind) dmg *= P.back;
    else if (P && zone === 'torso') { if (this.vest > 0) { armoured = true; dmg *= P.front; this.vest = Math.max(0, this.vest - raw * P.wear); } }
    else if (zone === 'torso' && this.vest > 0) { armoured = true; dmg *= 1 - ARMOUR.vest.absorb; this.vest = Math.max(0, this.vest - raw * ARMOUR.vest.wear); }
    else if (zone === 'head' && this.helmet > 0) { armoured = true; dmg *= 1 - ARMOUR.helmet.absorb; this.helmet = Math.max(0, this.helmet - raw * ARMOUR.helmet.wear); }
    this.health -= dmg;
    this.flinch = Math.min(1, this.flinch + (P ? dmg / 130 : 0.35 + dmg / 90));
    this.flinchDir = copy(dir);
    this.flinchZone = zone;
    this.hurtAt = this.now;
    this.suppression = clamp01(this.suppression + (P ? 0.08 : 0.3));
    if (this.health <= 0) { this.die(); return { dealt: dmg, armoured }; }
    if (this.awareness !== 'combat') {
      // Pain tells the direction, not the exact place.
      const d = Math.min(22, dist(this.pos, by.pos)) * this.g.rng.range(0.75, 1.2); this.foe = by;
      const guess = mad(this.pos, dir, -d);
      this.known = { pos: { x: guess.x, y: this.pos.y, z: guess.z }, time: this.now, error: 5, seen: false, who: by };
      this.lastSeen = this.now;
      this.enterCombat();
      this.announced = true;
      this.say('hit');
      this.setTask('engage', 0.2);
    } else if (this.g.rng.chance(0.4)) this.say('hit');
    this.decideT = Math.min(this.decideT, 0.1);
    return { dealt: dmg, armoured };
  }

  private die(): void {
    this.dead = true;
    this.health = 0;
    this.deadAt = this.now;
    this.sees = false;
    this.cover = null;
    if (this.squad.flanker === this) this.squad.flanker = null;
    if (this.task === 'radio' || (this.task === 'alarm' && this.taskDur > 90)) this.g.emit({ type: 'alarm', phase: 'stopped', how: this.task === 'radio' ? 'radio' : 'panel', pos: this.eye() });
    if (this.squad.caller === this) this.squad.caller = this.squad.alive().find((e) => !e.tier.plate) ?? null;
    const witness = this.squad.alive().find((e) => e.awareness === 'combat' && dist(e.pos, this.pos) < 22);
    witness?.say('manDown');
  }

  /** Shared so the noise of a callout matches the balance table. */
  static readonly calloutRange = NOISE.callout;
}

function pickWeighted<T>(list: [T, number][], u: number): T {
  let x = u * list.reduce((n, [, w]) => n + w, 0);
  for (const [v, w] of list) { x -= w; if (x <= 0) return v; }
  return list[list.length - 1][0];
}

function jitter(d: V3, degrees: number, a: number, b: number): V3 {
  return dirFrom(yawOf(d) + a * degrees * 0.55 * DEG, pitchOf(d) + b * degrees * 0.55 * DEG);
}
