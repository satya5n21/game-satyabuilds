import { type V3, clamp01, copy, dirFrom, dist, dist2d, dot, mad, norm, sub, yawOf } from '../core/math.ts';
import { Rng } from '../core/rng.ts';
import { isQuiet } from '../data/attachments.ts';
import { NOISE } from '../data/balance.ts';
import { WEAPONS, type WeaponDef, type WeaponId } from '../data/weapons.ts';
import type { ContainerDef, DoorDef, GroupDef, LevelDef, StationDef, ZoneId } from '../levels/types.ts';
import { Enemy, type Foe } from './ai/enemy.ts';
import { ZONES } from '../data/contracts.ts';
import { zoneAt } from '../levels/district.ts';
import { type Knowledge, Squad } from './ai/squad.ts';
import { type Magazine, loadedRounds, makeMag, makeWeapon } from './armoury.ts';
import { type Projectile, stepProjectiles } from './ballistics.ts';
import { type Box, BULLET, CollisionWorld, MOVE, SIGHT } from './collision.ts';
import type { Callout, GameEvent, Zone } from './events.ts';
import { CONTAINERS, POCKET_LOOT, rollEntry } from '../data/loot.ts';
import { ITEMS, type ItemId } from '../data/items.ts';
import { Carry, Grid, type Item, def as defOf, loadRounds, magItem, makeItem, weaponItem } from './inventory.ts';
import { Mission, type MissionPlan } from './mission.ts';
import type { Pose } from './hitbox.ts';
import type { DocumentId } from '../data/documents.ts';
import type { LightSampler } from './light.ts';
import { Gate, Lift, type Machine } from './machines.ts';
import { Response } from './response.ts';
import { CONDITIONS, type ConditionDef, type ConditionId, SUNS } from '../data/conditions.ts';
import { DOCUMENTS } from '../data/documents.ts';
import { NavGrid } from './nav.ts';
import { Player, type PlayerInput, heldInput } from './player.ts';

export interface Door { def: DoorDef; box: Box; open: boolean; /** 0 closed, 1 open. */ swing: number }
export interface Pane { id: string; box: Box; broken: boolean }
/** Something lying in the open. */
export interface Pickup { id: number; item: Item; pos: V3; yaw: number; spareMags: number; taken: boolean }
/** A container or a body. Contents are decided when the level starts, or when the enemy dies. */
export interface Stash { id: string; name: string; pos: V3; grid: Grid; time: number; searched: boolean; def: ContainerDef | null }

export type Interaction =
  | { kind: 'weapon'; label: string; pickup: Pickup }
  | { kind: 'station'; label: string; station: StationDef }
  | { kind: 'door'; label: string; door: Door }
  | { kind: 'search'; label: string; stash: Stash }
  | { kind: 'use'; label: string; machine: Machine };

interface Actor { id: number; dead: boolean; pose: Pose; suppress(distance: number, by: number): void }

export interface GameOptions { seed: number; light?: LightSampler | null; enemies?: boolean; /** Weather and time of day. The level's own when missing. */ condition?: ConditionId; /** Zones without a closed gate in front. All of them when missing. */ zones?: ZoneId[]; /** What the player brings. Without it they get the training kit. */ carry?: Carry; mission?: MissionPlan }

/** What everyone wears in the training yard. */
function trainingKit(): Carry {
  const c = new Carry();
  c.slots.rig = makeItem('assaultRig'); c.slots.armour = makeItem('patrolVest'); c.slots.sidearm = makeItem('tarnp9');
  for (let i = 0; i < 2; i++) c.stow(makeItem('mag:tarnp9'));
  c.give('bandage', 3); c.give('medkit');
  return c;
}

const GRIDS = new WeakMap<LevelDef, Map<string, NavGrid>>();
const REACH = 2.3;
export const ALL_ZONES: ZoneId[] = ['forest', 'downtown', 'industrial', 'underground'];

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
  readonly gates: Gate[] = [];
  readonly lifts: Lift[] = [];
  readonly machines: Machine[] = [];
  readonly response: Response;
  readonly condition: ConditionDef | null;
  readonly zones: ZoneId[];
  /** Papers read this time. */
  readonly read = new Set<string>();
  /** The machine being worked on. */
  working: { machine: Machine; t: number } | null = null;
  pickups: Pickup[] = [];
  readonly stashes: Stash[] = [];
  /** The container or body being searched, and the one that lies open. */
  searching: { stash: Stash; t: number } | null = null;
  open: Stash | null = null;
  /** Magazines being filled by hand, one round at a time. */
  packing: { mags: Item[]; t: number } | null = null;
  readonly mission: Mission | null = null;
  /** Storage next to the player whose ammunition may be used for loading: the stash in the hideout. */
  stores: Grid[] = [];
  /** Drained by the presentation every frame. */
  events: GameEvent[] = [];
  time = 0;
  kills = 0;
  shotsFired = 0;
  shotsHit = 0;
  cleared = false;
  target: Interaction | null = null;
  light: LightSampler | null;
  private nextActor = 1;
  private nextShot = 1;
  private nextId = 1;
  private pathBudget = 3;
  private actorList: Actor[] = [];

  constructor(level: LevelDef, options: GameOptions) {
    this.level = level;
    this.rng = new Rng(options.seed);
    this.light = options.light ?? null;
    this.condition = options.condition ? CONDITIONS[options.condition] : null;
    this.zones = options.zones ?? ALL_ZONES;
    for (const b of level.boxes) if (b.flags) this.world.add(b);
    level.props.filter((q) => q.kind === 'target').forEach((q, i) => {
      this.world.add({ x: q.x, y: q.y + 1.3, z: q.z, hx: 0.24, hy: 0.36, hz: 0.02, yaw: q.yaw, flags: BULLET, surface: 'steel', tag: `target:${i}` });
    });
    this.world.build();
    // Open door leaves stand in the way beside their doorway, so paths keep clear of where they swing to.
    const leaves = level.doors.map((d) => { const yaw = d.yaw + d.swing, h = d.width / 2; return { x: d.hinge.x + Math.cos(yaw) * h, y: d.hinge.y + d.height / 2, z: d.hinge.z - Math.sin(yaw) * h, hx: h, hy: d.height / 2, hz: 0.025, yaw, flags: MOVE, surface: d.mat }; });
    // The ground never changes, so one grid serves every visit.
    const open = (z: ZoneId): boolean => this.zones.includes(z), shut = (level.gates ?? []).filter((q) => !open(q.locks)), key = shut.map((q) => q.id).join();
    for (const q of shut) leaves.push({ x: q.x, y: q.y, z: q.z, hx: q.hx, hy: q.hy, hz: q.hz, yaw: q.yaw, flags: MOVE, surface: 'steel' });
    // Nobody but the player rides the lift, so its shaft is closed to paths.
    for (const q of level.lifts ?? []) leaves.push({ x: q.x, y: (q.low + q.high) / 2 + 1, z: q.z, hx: q.hx + 0.2, hy: (q.high - q.low) / 2 + 1.5, hz: q.hz + 0.2, yaw: 0, flags: MOVE, surface: 'steel' });
    const grids = GRIDS.get(level) ?? new Map<string, NavGrid>(); GRIDS.set(level, grids);
    this.nav = grids.get(key) ?? new NavGrid(this.world, level.bounds, level.spawn.pos, leaves); if (!grids.has(key)) { grids.clear(); grids.set(key, this.nav); }
    for (const q of level.gates ?? []) this.gates.push(new Gate(this, q, open(q.locks)));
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
    const from = level.entries?.find((e) => e.id === options.mission?.entry) ?? level.spawn;
    this.player = new Player(this, from.pos, from.yaw, options.carry ?? trainingKit());
    for (const w of level.weapons) this.pickups.push({ id: this.nextId++, item: makeItem(w.weapon), pos: copy(w.pos), yaw: w.yaw, spareMags: w.spareMags, taken: false });
    for (const q of level.lifts ?? []) this.addLift(new Lift(this, q, open('industrial') && open('underground')));
    this.response = new Response(this);
    for (const d of level.docs ?? []) this.addDocument(d.doc, d.pos, d.yaw);
    const h = this.player.hands;
    h.slung = !!level.safe;
    h.begin([0, 1, 2].find((i) => h.slot(i)) ?? 2);
    for (const c of level.containers ?? []) this.stashes.push(this.fill(c));
    if (options.mission) this.mission = new Mission(this, options.mission);
    if (options.enemies !== false) this.populate();
  }

  // ---- Machines -------------------------------------------------------------------------------------------------

  private addLift(l: Lift): void {
    this.lifts.push(l);
    l.def.buttons.forEach((b, i) => {
      const other = (): 'low' | 'high' => (l.goal === l.def.high ? 'low' : 'high'), to = (): 'low' | 'high' => (b.on === 'ride' ? other() : b.on);
      const m: Machine = {
        id: `${l.def.id}:${i}`, look: b.on === 'ride' ? 'none' : 'keypad', pos: copy(b.pos), yaw: Math.PI, time: 0, lamp: l.powered ? 'green' : 'off',
        label: () => (!l.powered ? 'Lift. No power' : l.moving || (b.on !== 'ride' && l.goal === l.def[b.on]) ? null : b.on === 'ride' ? (to() === 'low' ? 'Go down' : 'Go up') : 'Call the lift'),
        use: () => { if (l.powered) { this.player.mech('selector', 2); l.send(to()); } else this.player.notice('The lift has no power'); },
      };
      if (b.on === 'ride') Object.defineProperty(m, 'pos', { get: () => ({ x: b.pos.x, y: l.y + b.pos.y, z: b.pos.z }) });
      this.machines.push(m);
    });
  }
  private addDocument(id: DocumentId, pos: V3, yaw: number): void {
    this.machines.push({ id: `doc:${id}`, look: 'document', pos: copy(pos), yaw, time: 0, lamp: 'off', label: () => `Read ${DOCUMENTS[id].title}`, use: () => { this.read.add(id); this.player.mech('search', 2); this.emit({ type: 'document', id }); } });
  }
  /** Where something on a wall or post should face: the side with the most room. */
  facing(p: V3): number {
    let best = 0, far = -1;
    for (let i = 0; i < 8; i++) { const yaw = (i * Math.PI) / 4, d = this.world.raycast(p, dirFrom(yaw, 0), 3, MOVE)?.t ?? 3; if (d > far + 0.05) { far = d; best = yaw; } }
    return best;
  }
  private stepWork(dt: number): void {
    const w = this.working, p = this.player;
    if (!w) return;
    if (p.dead || dist(w.machine.pos, p.eye()) > REACH + 0.6 || p.hands.sinceShot < 0.1 || p.sprinting || !w.machine.label()) { this.working = null; return; }
    w.t += dt;
    if (w.t >= w.machine.time) { this.working = null; w.machine.use(); }
  }

  newActor(): number { return this.nextActor++; }
  foeOf(id: number): Foe { return this.enemies.find((e) => e.id === id) ?? this.player; }
  sameSide(a: number, b: number): boolean { const x = this.enemies.find((e) => e.id === a), y = this.enemies.find((e) => e.id === b); return !x || !y || x.faction === y.faction; }
  private factions = 0;
  /** The closest living member of another faction, but only where the player could notice the fight. */
  rivalNear(e: Enemy): Enemy | null {
    if (this.factions < 2 || dist(e.pos, this.player.pos) > 85) return null;
    let best: Enemy | null = null, bd = e.tier.sight.range;
    for (const x of this.enemies) { if (x.dead || x.faction === e.faction || Math.abs(x.pos.y - e.pos.y) > 5) continue; const d = dist2d(x.pos, e.pos); if (d < bd) { bd = d; best = x; } }
    return best;
  }

  // ---- Population -----------------------------------------------------------------------------------------------

  /** Decides what a container holds this time. */
  private fill(c: ContainerDef): Stash {
    const t = CONTAINERS[c.kind], grid = new Grid(...t.size);
    for (let i = this.rng.int(...t.rolls); i > 0; i--) { const e = rollEntry(t.entries, this.rng), it = makeItem(e.id, e.n); this.wearDown(it); grid.add(it); }
    return { id: c.id, name: t.name, pos: c.pos, grid, time: t.time, searched: false, def: c };
  }
  /** Found things have had a life already. */
  private wearDown(it: Item): void {
    if (it.weapon) { it.weapon.condition = this.rng.range(0.5, 0.9); if (it.weapon.mag) it.weapon.mag.rounds = this.rng.int(0, it.weapon.mag.capacity); it.weapon.chambered = false; }
    if (it.mag) it.mag.rounds = this.rng.int(Math.floor(it.mag.capacity / 3), it.mag.capacity);
    if (it.wear !== undefined) it.wear = Math.round(it.wear * this.rng.range(0.4, 0.9));
  }

  /** Where on which route someone begins. Nobody may stand in view of a player who has only just arrived. */
  private startOf(routes: V3[][], i: number): [V3[], number] {
    const from = this.mission?.entry.pos, first = routes[i % routes.length];
    if (!from) return [first, this.rng.int(0, first.length - 1)];
    const eye = { x: from.x, y: from.y + 1.6, z: from.z };
    // His own route first, then the others, each from a random point.
    for (let r = 0; r < routes.length; r++) {
      const route = routes[(i + r) % routes.length], s = this.rng.int(0, route.length - 1);
      for (let k = 0; k < route.length; k++) {
        const n = (s + k) % route.length, q = route[n], next = route[(n + 1) % route.length], seen = (a: V3): boolean => this.world.clear(eye, { x: a.x, y: a.y + 1.5, z: a.z }, SIGHT);
        if (dist2d(q, from) > 26 && !seen(q) && !seen({ x: q.x + (next.x - q.x) * 0.4, y: q.y, z: q.z + (next.z - q.z) * 0.4 })) return [route, n];
      }
    }
    let far = 0; first.forEach((q, n) => { if (dist2d(q, from) > dist2d(first[far], from)) far = n; });
    return [first, far];
  }

  /** Places a fresh set of enemies on random patrol routes. */
  populate(groups: GroupDef[] = this.mission ? this.mission.groups() : this.level.groups): void {
    this.enemies = [];
    this.squads = [];
    this.cleared = false;
    for (const g of groups) {
      const squad = new Squad(g.squad, g.faction, g.zone);
      this.squads.push(squad);
      const routes = this.rng.shuffle([...g.routes]);
      g.members.forEach((m, i) => {
        const [route, start] = this.startOf(routes, i);
        const ordered = [...route.slice(start), ...route.slice(0, start)];
        const node = this.nav.nearest(ordered[0]);
        const pos = this.nav.pos(node);
        if (i >= routes.length) pos.x += 0.9;
        const next = ordered[1] ?? ordered[0];
        this.enemies.push(new Enemy(this, this.nextActor++, squad, { tier: m.tier, weapon: m.weapon, name: m.name, pos, yaw: yawOf(sub(next, pos)), route: ordered }));
      });
      // One in most squads has a radio.
      if (squad.zone && (squad.faction !== 'hollow' || this.rng.chance(0.5))) squad.caller = squad.members.find((m) => !m.tier.plate) ?? null;
    }
    this.factions = new Set(this.enemies.map((e) => e.faction)).size; this.mission?.handKeys();
  }

  aliveEnemies(): number { return this.enemies.reduce((n, e) => n + (e.dead ? 0 : 1), 0); }
  weaponOf(actor: number): WeaponId | null { return this.enemies.find((e) => e.id === actor)?.def.id ?? null; }

  /** Everyone who can be hit. */
  actors(): Actor[] { return this.actorList; }

  // ---- Frame ----------------------------------------------------------------------------------------------------

  update(dt: number, input: PlayerInput): void {
    // Long frames are split so fast movement and springs stay stable.
    const n = Math.max(1, Math.ceil(dt / 0.021));
    for (let i = 0; i < n; i++) this.step(dt / n, i === 0 ? input : heldInput(input));
  }

  private step(dt: number, input: PlayerInput): void {
    this.time += dt;
    this.pathBudget = Math.min(3, this.pathBudget + dt * 40);
    this.actorList = [this.player, ...this.enemies];
    for (const l of this.lifts) l.step(dt);
    this.player.update(dt, input);
    for (const e of this.enemies) e.update(dt);
    stepProjectiles(this, dt);
    this.response.step(dt);
    for (const d of this.doors) this.stepDoor(d, dt);
    this.target = this.player.dead || this.player.vault ? null : this.findInteraction();
    if (input.interact && (this.searching || this.working)) this.searching = this.working = null;
    else if (input.interact && this.target) this.interact(this.target);
    this.stepSearch(dt);
    this.stepWork(dt);
    this.stepPacking(dt);
    this.mission?.step(dt);
    if (!this.mission && !this.cleared && this.enemies.length && this.aliveEnemies() === 0) { this.cleared = true; this.emit({ type: 'cleared' }); }
  }

  /** Limits how many paths are searched per moment, to avoid hitches when a squad reacts together. */
  mayPath(): boolean { return this.pathBudget >= 1; }
  private readonly guns: { by: Enemy; until: number }[] = []; private readonly aimers: { by: Enemy; until: number }[] = [];
  /** Fewer still aim properly at the player, whichever squads they belong to. */
  mayAim(e: Enemy): boolean {
    const now = this.time, a = this.aimers; for (let i = a.length - 1; i >= 0; i--) if (a[i].until < now || a[i].by.dead) a.splice(i, 1);
    if (a.some((q) => q.by === e)) return true;
    if (a.length >= (this.mission ? ZONES[zoneAt(this.player.pos)].aim : 2)) return false;
    a.push({ by: e, until: now + 2.6 }); return true;
  }
  /** Only a few enemies fire at the player at once; the rest keep moving or cover. Anybody very close always may. */
  mayFire(e: Enemy): boolean {
    const p = this.player.pos, now = this.time; for (let i = this.guns.length - 1; i >= 0; i--) if (this.guns[i].until < now || this.guns[i].by.dead) this.guns.splice(i, 1);
    if (this.guns.some((q) => q.by === e)) return true;
    if (Math.hypot(e.pos.x - p.x, e.pos.z - p.z) > 6 && this.guns.length >= (this.mission ? ZONES[zoneAt(p)].guns : 4)) return false;
    this.guns.push({ by: e, until: now + 2.4 }); return true;
  }
  /** Whether a squad leaves its post for distant gunfire. Once enough others are on their way, it stays and watches. */
  answers(s: Squad): boolean {
    if (!this.mission) return true;
    const busy = (q: Squad): boolean => q.members.some((m) => !m.dead && m.awareness !== 'unaware');
    return busy(s) || this.squads.filter((q) => q !== s && busy(q)).length < ZONES[s.zone ?? 'downtown'].answer;
  }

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
    if (line === 'chatter') return;
    for (const e of this.enemies) {
      if (e === who || e.dead || e.faction !== who.faction) continue;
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
    const c = this.condition, power = c ? (c.sun ? c.direct.power : 0) : this.level.sun.power, dir = c?.sun ? SUNS[c.sun] : this.level.sun.dir;
    if (power > 0 && p.y > -2 && this.world.raycast(q, mulNeg(dir), 80, SIGHT) === null) l += 0.5 * Math.min(1, power / 2.7);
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
    this.emit({ type: 'shot', actor, weapon: def.id, pos: copy(from), dir: copy(dir), noise: def.noise, quiet: isQuiet(def, WEAPONS[def.id]) });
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
    // Friendly fire inside a faction is ignored; they already avoid shooting through each other.
    if (!e || e.dead || (p.owner > 0 && this.sameSide(victim, p.owner))) return;
    const r = e.hurt(damage, zone, dir, this.foeOf(p.owner)), mine = p.owner === 0;
    if (mine && p.shotId !== this.lastHitShot) { this.shotsHit++; this.lastHitShot = p.shotId; }
    if (e.dead) {
      this.dropWeapon(e);
      this.stashes.push(this.body(e));
      if (mine) this.kills++;
      if (this.mission) { if (mine && zone === 'head') this.mission.heads++; if (e.title) { this.mission.targetDown = true; this.player.notice(`${e.title} is dead`); } }
    }
    this.emit({ type: 'hit', victim, attacker: p.owner, zone, pos, dir, damage: r.dealt, armoured: r.armoured, killed: e.dead, weapon: p.def.id });
  }

  private dropWeapon(e: Enemy): void {
    const f = dirFrom(e.yaw + this.rng.range(-0.8, 0.8), 0);
    const at = mad(e.pos, f, 0.7);
    this.world.resolve(at, 0.2, at.y + 0.1, at.y + 0.6);
    const g = this.world.ground(at.x, at.z, 0.1, e.pos.y + 0.4);
    at.y = (g ? g.y : e.pos.y) + 0.04;
    const chambered = e.rounds > 0;
    this.pickups.push({ id: this.nextId++, item: weaponItem(makeWeapon(e.def.id, Math.min(e.def.capacity, Math.max(0, e.rounds - (chambered ? 1 : 0))), chambered, this.rng.range(0.55, 0.9))), pos: at, yaw: this.rng.range(-3, 3), spareMags: 0, taken: false });
  }

  /** What an enemy still has on them: spare ammunition, armour as it is now, and their pockets. */
  private body(e: Enemy): Stash {
    const grid = new Grid(6, 5), P = POCKET_LOOT[e.tier.id];
    if (e.title) grid.add(makeItem('dogTag'));
    if (e.key) grid.add(makeItem(e.key));
    if (e.vest > 0) { const v = makeItem(e.tier.plate ? 'plateVest' : 'patrolVest'); v.wear = Math.min(v.wear!, Math.round(e.vest)); grid.add(v); }
    if (e.helmet > 0) { const v = makeItem('ridgeHelmet'); v.wear = Math.min(v.wear!, Math.round(e.helmet)); grid.add(v); }
    if (e.def.reload.type === 'tube') { if (e.mags > 0) grid.add(makeItem('12ga', e.mags * 3)); }
    else for (let i = 0; i < e.mags; i++) grid.add(magItem(makeMag(e.def.id)));
    if (this.rng.chance(P.chance)) { const r = rollEntry(P.entries, this.rng); grid.add(makeItem(r.id, r.n)); }
    return { id: `body:${e.id}`, name: e.title ?? `${e.faction.name} ${e.faction.ranks[e.tier.id]}`, pos: { x: e.pos.x, y: e.pos.y + 0.25, z: e.pos.z }, grid, time: 0.9, searched: false, def: null };
  }

  /** Lays an item down at an exact place. */
  place(item: Item, pos: V3, yaw = 0): void { this.pickups.push({ id: this.nextId++, item, pos: copy(pos), yaw, spareMags: 0, taken: false }); }
  /** Lets go of an item at the player's feet. */
  drop(item: Item): void {
    const p = this.player, at = mad(p.pos, dirFrom(p.yaw + this.rng.range(-0.5, 0.5), 0), 0.75);
    this.world.resolve(at, 0.2, at.y + 0.1, at.y + 0.6);
    const g = this.world.ground(at.x, at.z, 0.1, p.pos.y + 0.6);
    at.y = (g ? g.y : p.pos.y) + (item.weapon ? 0.04 : 0);
    this.place(item, at, this.rng.range(-3, 3));
    p.mech('pickup', 3);
  }

  private stepSearch(dt: number): void {
    const p = this.player, far = (s: Stash): boolean => dist(s.pos, p.eye()) > REACH + 0.6;
    if (this.open && (p.dead || far(this.open))) this.open = null;
    const s = this.searching;
    if (!s) return;
    if (p.dead || far(s.stash) || p.hands.sinceShot < 0.1 || p.sprinting) { this.searching = null; return; }
    s.t += dt;
    if (s.t < s.stash.time) return;
    this.searching = null; s.stash.searched = true;
    if (this.mission && s.stash.def) this.mission.searched++;
    this.openStash(s.stash);
  }
  private openStash(s: Stash): void { this.open = s; this.player.mech('open', 4); this.emit({ type: 'opened', name: s.name }); }

  /** Fills magazines from loose rounds. Takes time in the field and none in the hideout. */
  fillMags(mags: Item[]): string | null {
    const c = this.player.carry, todo = mags.filter((m) => m.mag && m.mag.rounds < m.mag.capacity && this.loose(c, m.mag.ammo));
    if (!todo.length) return mags.some((m) => m.mag && m.mag.rounds < m.mag.capacity) ? 'No loose rounds that fit' : 'Magazine is full';
    if (this.level.safe) { for (const m of todo) this.pushRounds(m, Infinity); this.player.mech('magTap', 0); return null; }
    this.packing = { mags: todo, t: 0 };
    return null;
  }
  private loose(c: Carry, ammo: ItemId): boolean { return c.count(ammo) > 0 || this.stores.some((g) => g.items.some((i) => i.id === ammo)); }
  /** Loads every worn weapon and carried magazine. Only where it is safe. */
  loadAll(): string | null {
    const c = this.player.carry; let did = 0;
    if (!this.level.safe) return 'Not here';
    for (const s of ['primary1', 'primary2', 'sidearm'] as const) {
      const w = c.slots[s]?.weapon; if (!w) continue;
      const before = loadedRounds(w), tube = w.def.reload.type === 'tube';
      if (!tube && !w.mag) { const m = c.mags(w.def.id).sort((a, b) => b.mag!.rounds - a.mag!.rounds)[0]; if (m) { w.mag = m.mag!; c.detach(m); } }
      const shells: Item | null = tube ? { ...makeItem('12ga', 1), mag: { weapon: w.def.id, ammo: w.def.ammo, rounds: w.tube, capacity: w.def.capacity } as Magazine } : null, feed = tube ? shells : w.mag ? magItem(w.mag) : null;
      if (!feed) continue;
      this.pushRounds(feed, Infinity);
      if (!w.chambered && feed.mag!.rounds) { feed.mag!.rounds--; w.chambered = true; this.pushRounds(feed, 1); }
      if (tube) w.tube = feed.mag!.rounds;
      did += loadedRounds(w) - before;
    }
    for (const m of c.mags()) did += this.pushRounds(m, Infinity);
    if (did) this.player.mech('magTap', 0);
    return did ? null : 'Nothing to load, or no matching rounds here';
  }
  private pushRounds(m: Item, n: number): number {
    let done = 0;
    for (const g of [...this.player.carry.grids(), ...this.stores]) for (const s of [...g.items]) if (done < n && defOf(s).ammo === m.mag!.ammo) { done += loadRounds(s, m.mag!, n - done); if (s.n <= 0) g.remove(s); }
    return done;
  }
  private stepPacking(dt: number): void {
    const k = this.packing, p = this.player;
    if (!k) return;
    if (p.dead || p.sprinting || p.hands.sinceShot < 0.2 || p.hands.state === 'reload') { this.packing = null; return; }
    k.t += dt;
    if (k.t < 0.16) return;
    k.t -= 0.16;
    const m = k.mags[0];
    // A magazine that was moved into a weapon or left behind is skipped.
    if (!p.carry.holderOf(m) || !this.pushRounds(m, 1)) { k.mags.shift(); if (!k.mags.length) { this.packing = null; p.mech('magTap', 2); } return; }
    if (m.mag!.rounds % 3 === 0) p.mech('shell', 2);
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
      consider(p.pos, 0.36, () => ({ kind: 'weapon', label: `Take ${ITEMS[p.item.id].name}${p.item.n > 1 ? ` (${p.item.n})` : ''}`, pickup: p }));
    }
    for (const s of this.level.stations) {
      const label = { ammo: 'Restock ammunition', medical: 'Take medical supplies', armour: 'Put on a fresh vest', board: this.enemies.length ? 'Restart the exercise' : 'Start the exercise', missions: 'Look at the contracts', stash: 'Open the stash', supplier: 'Trade with the supplier', deploy: 'Leave for the district', range: 'Go to the training yard', leave: 'Leave the yard', archive: 'Look through the archive', workshop: 'Work on weapons', clinic: 'Use the medical station' }[s.kind];
      consider(s.pos, 0.45, () => ({ kind: 'station', label, station: s }), false);
    }
    for (const m of this.machines) {
      if (Math.abs(m.pos.x - eye.x) > 3 || Math.abs(m.pos.z - eye.z) > 3 || Math.abs(m.pos.y - eye.y) > 3) continue;
      consider(m.pos, 0.42, () => { const label = m.label(); return label ? { kind: 'use', label, machine: m } : null; }, m.look === 'document');
    }
    for (const s of this.stashes) {
      if (Math.abs(s.pos.x - eye.x) > 4 || Math.abs(s.pos.z - eye.z) > 4) continue;
      const name = !s.def ? `${s.name}'s body` : s.name.toLowerCase();
      consider(s.pos, s.def ? 0.42 : 0.6, () => ({ kind: 'search', label: !s.searched ? `Search ${name}` : s.grid.items.length ? `Open ${name}` : `Open ${name} (empty)`, stash: s }));
    }
    const hit = this.world.raycast(eye, dir, REACH, SIGHT | BULLET);
    if (hit?.box.tag?.startsWith('door:') && !best) {
      const door = this.doors.find((d) => d.box === hit.box)!;
      return { kind: 'door', label: door.open ? 'Close door' : 'Open door', door };
    }
    return best;
  }

  private interact(i: Interaction): void {
    switch (i.kind) {
      case 'weapon': this.take(i.pickup); return;
      case 'door': this.useDoor(i.door, true); return;
      case 'search':
        if (i.stash.searched) this.openStash(i.stash);
        else { this.searching = { stash: i.stash, t: 0 }; this.player.mech('search', 4); }
        return;
      case 'station': this.useStation(i.station); return;
      case 'use': if (i.machine.time > 0) { this.working = { machine: i.machine, t: 0 }; this.player.mech('search', 4); } else i.machine.use(); return;
    }
  }

  take(k: Pickup): void {
    const h = this.player.hands, c = h.carry, w = k.item.weapon, name = ITEMS[k.item.id].name;
    const done = (text: string): void => { k.taken = true; this.pickups = this.pickups.filter((x) => !x.taken); this.player.mech('pickup', 3); this.player.notice(text); };
    if (!w) {
      const n = k.item.n;
      if (c.take(k.item)) done(n > 1 ? `${name} (${n})` : name); else this.player.notice(`No room for the ${name.toLowerCase()}${k.item.id === this.mission?.contract.item ? '. Drop something from your bags first' : ''}`);
      return;
    }
    const def = w.def, free = def.slot === 'primary' ? [0, 1].find((i) => !h.slot(i)) : h.slot(2) ? undefined : 2;
    if (free === undefined && c.stow(k.item)) { done(`${name}, in the bag`); return; }
    const slot = free ?? (def.slot === 'primary' ? (h.active < 2 ? h.active : 0) : 2), old = h.slot(slot);
    if (h.state === 'reload' && slot === h.active) return;
    if (old) this.pickups.push({ id: this.nextId++, item: c.slots[(['primary1', 'primary2', 'sidearm'] as const)[slot]]!, pos: copy(k.pos), yaw: k.yaw, spareMags: 0, taken: false });
    c.slots[(['primary1', 'primary2', 'sidearm'] as const)[slot]] = k.item;
    if (def.reload.type === 'tube') { if (k.spareMags) c.give('12ga', k.spareMags); } else for (let i = 0; i < k.spareMags; i++) c.stow(magItem(makeMag(def.id)));
    h.begin(slot);
    done(loadedRounds(w) ? name : `${name}, empty`);
  }

  private useStation(s: StationDef): void {
    const p = this.player;
    if (s.kind === 'ammo') { const did = p.hands.restock(4, 24); if (did) p.mech('magIn', 3); p.notice(did ? 'Ammunition restocked' : 'Ammunition already full'); }
    else if (s.kind === 'medical') {
      const c = p.hands.supplies, full = c.bandage >= 3 && c.medkit >= 2;
      if (c.bandage < 3) p.carry.give('bandage', 3 - c.bandage);
      if (c.medkit < 2) p.carry.give('medkit', 2 - c.medkit);
      if (!full) p.mech('pickup', 3);
      p.notice(full ? 'Medical supplies already full' : 'Medical supplies taken');
    } else if (s.kind === 'armour') { const full = p.vest >= 90; p.vest = 90; if (!full) p.mech('rustle', 3); p.notice(full ? 'Vest is undamaged' : 'Fresh vest on'); }
    else if (s.kind !== 'board') this.emit({ type: 'station', kind: s.kind });
    else {
      this.populate();
      p.mech('selector', 0);
      p.notice(`${this.enemies.length} hostiles in the yard`);
    }
  }
}

const mulNeg = (v: V3): V3 => ({ x: -v.x, y: -v.y, z: -v.z });
