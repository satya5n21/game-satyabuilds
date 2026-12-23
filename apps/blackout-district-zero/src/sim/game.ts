import { type V3, clamp01, copy, dirFrom, dist, dist2d, dot, mad, norm, sub, yawOf } from '../core/math.ts';
import { Rng } from '../core/rng.ts';
import { NOISE } from '../data/balance.ts';
import type { WeaponDef, WeaponId } from '../data/weapons.ts';
import type { DoorDef, LevelDef, StationDef } from '../levels/types.ts';
import { Enemy } from './ai/enemy.ts';
import { type Knowledge, Squad } from './ai/squad.ts';
import { type WeaponItem, loadedRounds, makeMag, makeWeapon } from './armoury.ts';
import { type Projectile, stepProjectiles } from './ballistics.ts';
import { type Box, BULLET, CollisionWorld, MOVE, SIGHT } from './collision.ts';
import type { Callout, GameEvent, Zone } from './events.ts';
import type { Pose } from './hitbox.ts';
import type { LightField } from './light.ts';
import { NavGrid } from './nav.ts';
import { Player, type PlayerInput } from './player.ts';

export interface Door { def: DoorDef; box: Box; open: boolean; /** 0 closed, 1 open. */ swing: number }
export interface Pane { id: string; box: Box; broken: boolean }
export interface Pickup { id: number; item: WeaponItem; pos: V3; yaw: number; spareMags: number; taken: boolean }

export type Interaction =
  | { kind: 'weapon'; label: string; pickup: Pickup }
  | { kind: 'station'; label: string; station: StationDef }
  | { kind: 'door'; label: string; door: Door }
  | { kind: 'body'; label: string; enemy: Enemy };

interface Actor { id: number; dead: boolean; pose: Pose; suppress(distance: number): void }

export interface GameOptions { seed: number; light?: LightField | null; enemies?: boolean }

const REACH = 2.3;

/** The whole running game without any presentation. */
export class GameSim {
  readonly level: LevelDef;
  readonly rng: Rng;
  readonly world = new CollisionWorld();
  readonly nav: NavGrid;
  readonly player: Player;
  enemies: Enemy[] = [];
  squads: Squad[] = [];
  readonly projectiles: Projectile[] = [];
  readonly doors: Door[] = [];
  readonly panes: Pane[] = [];
  pickups: Pickup[] = [];
  /** Drained by the presentation every frame. */
  events: GameEvent[] = [];
  time = 0;
  kills = 0;
  shotsFired = 0;
  shotsHit = 0;
  cleared = false;
  target: Interaction | null = null;
  light: LightField | null;
  private nextActor = 1;
  private nextShot = 1;
  private nextId = 1;
  private pathBudget = 3;
  private actorList: Actor[] = [];

  constructor(level: LevelDef, options: GameOptions) {
    this.level = level;
    this.rng = new Rng(options.seed);
    this.light = options.light ?? null;
    for (const b of level.boxes) if (b.flags) this.world.add(b);
    level.props.filter((q) => q.kind === 'target').forEach((q, i) => {
      this.world.add({ x: q.x, y: q.y + 1.3, z: q.z, hx: 0.24, hy: 0.36, hz: 0.02, yaw: q.yaw, flags: BULLET, surface: 'steel', tag: `target:${i}` });
    });
    this.world.build();
    this.nav = new NavGrid(this.world, level.bounds, level.spawn.pos);
    for (const d of level.doors) {
      const box = this.world.add({ x: 0, y: d.hinge.y + d.height / 2, z: 0, hx: d.width / 2, hy: d.height / 2, hz: 0.025, flags: MOVE | SIGHT | BULLET, surface: d.mat, tag: `door:${d.id}` }, true);
      const door: Door = { def: d, box, open: d.open, swing: d.open ? 1 : 0 };
      this.placeDoor(door);
      this.doors.push(door);
    }
    for (const p of level.panes) {
      const box = this.world.add({ x: p.x, y: p.y, z: p.z, hx: p.hx, hy: p.hy, hz: 0.012, yaw: p.yaw, flags: MOVE | BULLET, surface: 'glass', breakable: true, tag: `pane:${p.id}` }, true);
      this.panes.push({ id: p.id, box, broken: false });
    }
    this.player = new Player(this, level.spawn.pos, level.spawn.yaw);
    for (const w of level.weapons) this.pickups.push({ id: this.nextId++, item: makeWeapon(w.weapon), pos: copy(w.pos), yaw: w.yaw, spareMags: w.spareMags, taken: false });
    this.player.hands.give(makeWeapon('tarnp9'), 2);
    for (let i = 0; i < 2; i++) this.player.hands.mags.push(makeMag('tarnp9'));
    this.player.hands.supplies = { bandage: 3, medkit: 1 };
    this.player.hands.begin(2);
    if (options.enemies !== false) this.populate();
  }

  // ---- Population -----------------------------------------------------------------------------------------------

  /** Places a fresh set of enemies on random patrol routes. */
  populate(): void {
    this.enemies = [];
    this.squads = [];
    this.cleared = false;
    for (const g of this.level.groups) {
      const squad = new Squad(g.squad);
      this.squads.push(squad);
      const routes = this.rng.shuffle([...g.routes]);
      g.members.forEach((m, i) => {
        const route = routes[i % routes.length];
        const start = this.rng.int(0, route.length - 1);
        const ordered = [...route.slice(start), ...route.slice(0, start)];
        const node = this.nav.nearest(ordered[0]);
        const pos = this.nav.pos(node);
        if (i >= routes.length) pos.x += 0.9;
        const next = ordered[1] ?? ordered[0];
        this.enemies.push(new Enemy(this, this.nextActor++, squad, { tier: m.tier, weapon: m.weapon, pos, yaw: yawOf(sub(next, pos)), route: ordered }));
      });
    }
  }

  aliveEnemies(): number { return this.enemies.reduce((n, e) => n + (e.dead ? 0 : 1), 0); }
  weaponOf(actor: number): WeaponId | null { return this.enemies.find((e) => e.id === actor)?.def.id ?? null; }

  /** Everyone who can be hit. */
  actors(): Actor[] { return this.actorList; }

  // ---- Frame ----------------------------------------------------------------------------------------------------

  update(dt: number, input: PlayerInput): void {
    // Long frames are split so fast movement and springs stay stable.
    const n = Math.max(1, Math.ceil(dt / 0.021));
    for (let i = 0; i < n; i++) this.step(dt / n, i === 0 ? input : { ...input, firePressed: false, reload: false, mode: false, inspect: false, check: false, slot: -1, bandage: false, medkit: false, jump: false, interact: false });
  }

  private step(dt: number, input: PlayerInput): void {
    this.time += dt;
    this.pathBudget = Math.min(3, this.pathBudget + dt * 40);
    this.actorList = [this.player, ...this.enemies];
    this.player.update(dt, input);
    for (const e of this.enemies) e.update(dt);
    stepProjectiles(this, dt);
    for (const d of this.doors) this.stepDoor(d, dt);
    this.target = this.player.dead || this.player.vault ? null : this.findInteraction();
    if (input.interact && this.target) this.interact(this.target);
    if (!this.cleared && this.enemies.length && this.aliveEnemies() === 0) { this.cleared = true; this.emit({ type: 'cleared' }); }
  }

  /** Limits how many paths are searched per moment, to avoid hitches when a squad reacts together. */
  mayPath(): boolean { return this.pathBudget >= 1; }
  path(from: V3, to: V3, penalty?: (n: number) => number): V3[] | null {
    this.pathBudget -= penalty ? 2 : 1;
    return this.nav.path(from, to, penalty);
  }

  // ---- Events and hearing ---------------------------------------------------------------------------------------

  emit(e: GameEvent): void {
    this.events.push(e);
    if (!e.noise || !('pos' in e)) return;
    const actor = 'actor' in e ? e.actor : 0;
    const gunfire = e.type === 'shot';
    // Allies only react to each other's shots and callouts, and callouts travel separately.
    if (actor > 0 && !gunfire) return;
    for (const l of this.enemies) {
      if (l.dead || l.id === actor) continue;
      const range = e.noise * l.tier.hearing, d = dist(e.pos, l.pos);
      if (d > range) continue;
      const walls = this.world.countBetween({ x: e.pos.x, y: e.pos.y + 0.3, z: e.pos.z }, l.eye(), SIGHT, 5);
      const effective = d + walls * NOISE.wallLoss;
      if (effective < range) l.hear(e.pos, 1 - effective / range, gunfire ? 'gunfire' : e.type === 'step' || e.type === 'land' ? 'step' : 'other', walls);
    }
  }

  private lastLines = new Map<string, number>();

  /** An enemy speaks. The player hears it, and allies in earshot learn from it. */
  callout(who: Enemy, line: Callout, info: Knowledge | null): void {
    const key = `${who.squad.id}:${line}`;
    // Urgent lines may follow closely on another; idle remarks wait for a pause.
    const urgent = line === 'contact' || line === 'flanking' || line === 'retreat' || line === 'reloading' || line === 'manDown';
    const spoken = this.time - who.squad.lastCallout > (urgent ? 0.35 : 1.2) && this.time - (this.lastLines.get(key) ?? -99) > 5;
    // The warning always reaches allies, even when somebody else is already shouting.
    if (!spoken && line !== 'contact') return;
    if (spoken) {
      who.squad.lastCallout = this.time;
      this.lastLines.set(key, this.time);
      this.emit({ type: 'callout', actor: who.id, line, pos: who.eye(), noise: NOISE.callout });
    }
    for (const e of this.enemies) {
      if (e === who || e.dead) continue;
      const d = dist(e.pos, who.pos);
      if (d > NOISE.callout + 4) continue;
      if (d + this.world.countBetween(who.eye(), e.eye(), SIGHT, 5) * 3.5 < NOISE.callout) e.listen(line, info, who);
    }
  }

  /** How well lit a point is for enemy eyes, 0 to 1. */
  lightAt(p: V3): number {
    const q = { x: p.x, y: p.y + 1, z: p.z };
    let l = 0.35;
    if (this.light) { const [r, g, b] = this.light.sample(q); l = clamp01((r * 0.3 + g * 0.6 + b * 0.1) * 1.5); }
    const s = this.level.sun;
    if (this.world.raycast(q, mulNeg(s.dir), 80, SIGHT) === null) l += 0.5;
    return clamp01(l);
  }

  // ---- Shooting -------------------------------------------------------------------------------------------------

  fire(actor: number, def: WeaponDef, from: V3, dirOf: () => V3, dir: V3): void {
    const shotId = this.nextShot++;
    if (actor === 0) this.shotsFired++;
    for (let i = 0; i < def.pellets; i++) {
      const d = dirOf();
      this.projectiles.push({
        id: this.nextId++, shotId, owner: actor, def, pos: copy(from), vel: { x: d.x * def.velocity, y: d.y * def.velocity, z: d.z * def.velocity },
        travelled: 0, energy: 1, tracer: actor > 0 ? shotId % 3 === 0 && def.pellets === 1 : def.tracerEvery > 0 && shotId % def.tracerEvery === 0,
        age: 0, hitActors: [], missed: [], inside: null,
      });
    }
    if (def.pellets > 1) {
      // Pellets share one cone around the aim line.
      const own = this.projectiles.slice(-def.pellets);
      own.forEach((p, i) => {
        const a = (i / def.pellets) * Math.PI * 2 + this.rng.next(), r = Math.tan((def.spread.pellet * Math.PI) / 180) * (i === 0 ? 0.15 : Math.sqrt(this.rng.range(0.2, 1)));
        const f = norm(p.vel), right = norm({ x: -f.z, y: 0, z: f.x }), up = { x: right.y * f.z - right.z * f.y, y: right.z * f.x - right.x * f.z, z: right.x * f.y - right.y * f.x };
        const q = norm({
          x: f.x + (right.x * Math.cos(a) + up.x * Math.sin(a)) * r, y: f.y + (right.y * Math.cos(a) + up.y * Math.sin(a)) * r, z: f.z + (right.z * Math.cos(a) + up.z * Math.sin(a)) * r,
        });
        p.vel = { x: q.x * def.velocity, y: q.y * def.velocity, z: q.z * def.velocity };
      });
    }
    this.emit({ type: 'shot', actor, weapon: def.id, pos: copy(from), dir: copy(dir), noise: def.noise });
    if (def.kind !== 'shotgun') this.emit({ type: 'casing', actor, weapon: def.id, pos: copy(from) });
  }

  private lastHitShot = -1;

  applyHit(victim: number, p: Projectile, zone: Zone, pos: V3, dir: V3, damage: number): void {
    if (victim === 0) {
      const r = this.player.hurt(damage, zone, p.shotId, p.owner, dir, p.travelled);
      this.emit({ type: 'hit', victim, attacker: p.owner, zone, pos, dir, damage: r.dealt, armoured: r.armoured, killed: this.player.dead, weapon: p.def.id });
      return;
    }
    const e = this.enemies.find((x) => x.id === victim);
    // Friendly fire between enemies is ignored; they already avoid shooting through each other.
    if (!e || e.dead || p.owner > 0) return;
    const r = e.hurt(damage, zone, dir);
    if (p.shotId !== this.lastHitShot) { this.shotsHit++; this.lastHitShot = p.shotId; }
    if (e.dead) this.dropWeapon(e);
    if (e.dead) this.kills++;
    this.emit({ type: 'hit', victim, attacker: p.owner, zone, pos, dir, damage: r.dealt, armoured: r.armoured, killed: e.dead, weapon: p.def.id });
  }

  private dropWeapon(e: Enemy): void {
    const f = dirFrom(e.yaw + this.rng.range(-0.8, 0.8), 0);
    const at = mad(e.pos, f, 0.7);
    this.world.resolve(at, 0.2, at.y + 0.1, at.y + 0.6);
    const g = this.world.ground(at.x, at.z, 0.1, e.pos.y + 0.4);
    at.y = (g ? g.y : e.pos.y) + 0.04;
    const chambered = e.rounds > 0;
    this.pickups.push({ id: this.nextId++, item: makeWeapon(e.def.id, Math.max(0, e.rounds - (chambered ? 1 : 0)), chambered, this.rng.range(0.55, 0.9)), pos: at, yaw: this.rng.range(-3, 3), spareMags: 0, taken: false });
  }

  onBoxHit(box: Box, pos: V3, normal: V3, _dir: V3, p: Projectile): void {
    if (!box.tag) return;
    if (box.breakable) {
      const pane = this.panes.find((x) => x.box === box);
      if (pane && !pane.broken) {
        pane.broken = true;
        box.flags = 0;
        this.emit({ type: 'glass', pos, tag: pane.id, normal, noise: p.owner === 0 ? NOISE.glass : undefined });
      }
    } else if (box.tag.startsWith('target:') && p.owner === 0) {
      this.emit({ type: 'target', index: Number(box.tag.slice(7)), pos, zone: Math.hypot(pos.x - box.x, pos.y - box.y - 0.1) < 0.13 ? 'centre' : 'plate' });
    }
  }

  // ---- Doors ----------------------------------------------------------------------------------------------------

  private placeDoor(d: Door): void {
    const yaw = d.def.yaw + d.swing * d.def.swing;
    const b = d.box;
    b.c = Math.cos(yaw); b.s = Math.sin(yaw);
    b.x = d.def.hinge.x + b.c * b.hx; b.z = d.def.hinge.z - b.s * b.hx;
  }

  private stepDoor(d: Door, dt: number): void {
    const goal = d.open ? 1 : 0;
    if (d.swing === goal) { d.box.flags = MOVE | SIGHT | BULLET; return; }
    d.swing = d.swing < goal ? Math.min(goal, d.swing + dt * 2.6) : Math.max(goal, d.swing - dt * 2.6);
    this.placeDoor(d);
    // A moving door never traps anyone; it becomes solid again once nobody stands in it.
    d.box.flags = SIGHT | BULLET;
    if (d.swing === goal) {
      const near = [this.player.pos, ...this.enemies.filter((e) => !e.dead).map((e) => e.pos)].some((p) => dist2d(p, { x: d.box.x, y: 0, z: d.box.z }) < d.def.width / 2 + 0.35);
      if (near && !d.open) { d.open = true; }
    }
  }

  useDoor(d: Door, byPlayer: boolean): void {
    d.open = !d.open;
    const pos = { x: d.box.x, y: d.box.y, z: d.box.z };
    this.emit({ type: 'door', pos, open: d.open, noise: byPlayer ? NOISE.door : undefined });
  }

  openDoorsNear(p: V3, move: V3): void {
    for (const d of this.doors) {
      if (d.open) continue;
      const c = { x: d.box.x, y: p.y, z: d.box.z };
      if (dist2d(p, c) < 1.25 && Math.abs(d.box.y - p.y) < 2 && dot(sub(c, p), move) > 0) this.useDoor(d, false);
    }
  }

  // ---- Interaction ----------------------------------------------------------------------------------------------

  private findInteraction(): Interaction | null {
    const eye = this.player.eye(), dir = dirFrom(this.player.yaw, this.player.pitch);
    let best: Interaction | null = null, bs = 0.42;
    const consider = (pos: V3, radius: number, make: () => Interaction | null, needSight = true): void => {
      const to = sub(pos, eye), along = dot(to, dir);
      if (along < 0.1 || Math.hypot(to.x, to.y, to.z) > REACH + radius * 0.5) return;
      const off = Math.sqrt(Math.max(0, dot(to, to) - along * along)) / (radius / 0.3);
      if (off >= bs || (needSight && !this.world.clear(eye, { x: pos.x, y: pos.y + 0.06, z: pos.z }, SIGHT))) return;
      const it = make();
      if (it) { best = it; bs = off; }
    };
    for (const p of this.pickups) {
      if (p.taken) continue;
      consider(p.pos, 0.36, () => ({ kind: 'weapon', label: `Take ${p.item.def.name}`, pickup: p }));
    }
    for (const s of this.level.stations) {
      const label = { ammo: 'Restock ammunition', medical: 'Take medical supplies', armour: 'Put on a fresh vest', board: this.enemies.length ? 'Restart the exercise' : 'Start the exercise' }[s.kind];
      consider(s.pos, 0.45, () => ({ kind: 'station', label, station: s }), false);
    }
    for (const e of this.enemies) {
      if (!e.dead || e.looted || this.time - e.deadAt < 0.8) continue;
      const n = this.lootOf(e);
      if (n) consider({ x: e.pos.x, y: e.pos.y + 0.25, z: e.pos.z }, 0.6, () => ({ kind: 'body', label: n, enemy: e }));
    }
    const hit = this.world.raycast(eye, dir, REACH, SIGHT | BULLET);
    if (hit?.box.tag?.startsWith('door:') && !best) {
      const door = this.doors.find((d) => d.box === hit.box)!;
      return { kind: 'door', label: door.open ? 'Close door' : 'Open door', door };
    }
    return best;
  }

  private lootOf(e: Enemy): string | null {
    if (e.mags <= 0) return null;
    return e.def.reload.type === 'tube' ? 'Take shells' : `Take ${e.mags} ${e.def.name} magazine${e.mags > 1 ? 's' : ''}`;
  }

  private interact(i: Interaction): void {
    const p = this.player, h = p.hands;
    switch (i.kind) {
      case 'weapon': this.take(i.pickup); return;
      case 'door': this.useDoor(i.door, true); return;
      case 'body':
        i.enemy.looted = true;
        if (i.enemy.def.reload.type === 'tube') h.shells += i.enemy.mags * 3;
        else for (let n = 0; n < i.enemy.mags; n++) h.mags.push(makeMag(i.enemy.def.id));
        p.mech('pickup', 3);
        return;
      case 'station': this.useStation(i.station); return;
    }
  }

  take(k: Pickup): void {
    const h = this.player.hands, def = k.item.def;
    let slot = 2;
    if (def.slot === 'primary') slot = !h.slots[0] ? 0 : !h.slots[1] ? 1 : h.active < 2 ? h.active : 0;
    const old = h.slots[slot];
    if (h.state === 'reload' && slot === h.active) return;
    k.taken = true;
    if (old) this.pickups.push({ id: this.nextId++, item: old, pos: copy(k.pos), yaw: k.yaw, spareMags: 0, taken: false });
    h.slots[slot] = k.item;
    if (def.reload.type === 'tube') h.shells += k.spareMags; else for (let i = 0; i < k.spareMags; i++) h.mags.push(makeMag(def.id));
    this.player.mech('pickup', 3);
    h.begin(slot);
    this.pickups = this.pickups.filter((x) => !x.taken);
    this.emit({ type: 'notice', text: loadedRounds(k.item) ? def.name : `${def.name}, empty` });
  }

  private useStation(s: StationDef): void {
    const p = this.player;
    if (s.kind === 'ammo') { const did = p.hands.restock(4, 24); if (did) p.mech('magIn', 3); p.notice(did ? 'Ammunition restocked' : 'Ammunition already full'); }
    else if (s.kind === 'medical') {
      const c = p.hands.supplies, full = c.bandage >= 3 && c.medkit >= 2;
      p.hands.supplies = { bandage: Math.max(3, c.bandage), medkit: Math.max(2, c.medkit) };
      if (!full) p.mech('pickup', 3);
      p.notice(full ? 'Medical supplies already full' : 'Medical supplies taken');
    } else if (s.kind === 'armour') { const full = p.vest >= 90; p.vest = 90; if (!full) p.mech('rustle', 3); p.notice(full ? 'Vest is undamaged' : 'Fresh vest on'); }
    else {
      this.populate();
      p.mech('selector', 0);
      p.notice(`${this.enemies.length} hostiles in the yard`);
    }
  }
}

const mulNeg = (v: V3): V3 => ({ x: -v.x, y: -v.y, z: -v.z });
