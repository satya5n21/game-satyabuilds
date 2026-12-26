import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dist, dist2d, yawOf, sub, type V3 } from '../src/core/math.ts';
import { ZONES } from '../src/data/contracts.ts';
import { zoneAt } from '../src/levels/district.ts';
import { LIFT } from '../src/levels/industrial.ts';
import { LEVELS } from '../src/levels/index.ts';
import type { ZoneId } from '../src/levels/types.ts';
import { Enemy } from '../src/sim/ai/enemy.ts';
import { Squad } from '../src/sim/ai/squad.ts';
import { type Contract, generateContracts, recordsOf } from '../src/sim/contracts.ts';
import { ALL_ZONES, type GameOptions, GameSim } from '../src/sim/game.ts';
import { makeItem } from '../src/sim/inventory.ts';
import { type PlayerInput, idleInput } from '../src/sim/player.ts';
import { Profile } from '../src/sim/profile.ts';

const level = LEVELS.district(), places = level.places!, DT = 1 / 60;
const sim = (o: Partial<GameOptions> = {}): GameSim => new GameSim(level, { seed: 1, enemies: false, ...o });
const at = (g: GameSim, p: V3): void => { Object.assign(g.player.pos, p); };
const put = (g: GameSim, p: V3): void => { Object.assign(g.player.pos, g.nav.pos(g.nav.nearest(p))); };
const steps = (g: GameSim, seconds: number, input: Partial<PlayerInput> = {}, each?: () => void): void => { for (let i = 0; i < seconds * 60; i++) { g.update(DT, { ...idleInput(), ...(i ? { ...input, interact: false } : input) }); each?.(); g.events.length = 0; } };
/** Stands in front of a machine, looks at it and uses it. */
function use(g: GameSim, id: string, seconds = 3): void {
  const m = g.machines.find((x) => x.id === id)!; assert.ok(m, id);
  for (let r = 0.7; r < 1.7; r += 0.2) for (let a = 0; a < 16; a++) {
    put(g, { x: m.pos.x + Math.cos(a * 0.393) * r, y: m.pos.y - 0.9, z: m.pos.z + Math.sin(a * 0.393) * r });
    const to = sub(m.pos, g.player.eye()); g.player.yaw = yawOf(to); g.player.pitch = Math.atan2(to.y, Math.hypot(to.x, to.z)); steps(g, 0.04);
    if (g.target?.kind === 'use' && g.target.machine === m) { steps(g, seconds, { interact: true }); return; }
  }
  assert.fail(`${id} cannot be reached or seen`);
}
const KNOWN = { halcyon: 60, relief: 60, desk: 60 };
const contract = (zone: ZoneId, type: Contract['type'] | null = null): Contract => { for (let s = 1; s < 900; s++) { const c = generateContracts(s, KNOWN, places).find((x) => x.zone === zone && (!type || x.type === type)); if (c) return c; } throw new Error(`no ${type} in ${zone}`); };
const enemy = (g: GameSim, faction: 'hollow' | 'ashline' | 'meridian', tier: 'guard' | 'soldier' | 'heavy', pos: V3, yaw = 0, zone: ZoneId = 'downtown', squad = new Squad(`t${g.enemies.length}`, faction, zone)): Enemy => { const p = g.nav.pos(g.nav.nearest(pos)), e = new Enemy(g, g.newActor(), squad, { tier, pos: p, yaw, route: [p] }); g.enemies.push(e); if (!g.squads.includes(squad)) g.squads.push(squad); return e; };

test('every open zone has a contract on the board, and closed zones have none', () => {
  for (let seed = 1; seed <= 200; seed++) for (const zones of [['forest', 'downtown'], ALL_ZONES] as ZoneId[][]) {
    const c = generateContracts(seed, { halcyon: seed % 60, relief: seed % 50, desk: seed % 70 }, places.filter((p) => zones.includes(p.zone!)));
    assert.deepEqual(new Set(c.map((x) => x.zone)), new Set(zones), `seed ${seed}`); assert.equal(new Set(c.map((x) => x.type)).size, 5); assert.ok(c.some((x) => x.difficulty === 1));
  }
});

test('from every way in, for every zone, there are two ways out, one of them free, and nobody waits at the door', () => {
  for (const zone of ALL_ZONES) for (const e of level.entries!) for (let seed = 1; seed <= 3; seed++) {
    if (e.zone !== zone && !ZONES[zone].next.includes(e.zone!)) continue;
    const g = sim({ seed, mission: { contract: contract(zone), entry: e.id }, condition: 'dusk', enemies: true }), m = g.mission!;
    assert.ok(m.exits.length >= 2 && m.exits.some((x) => !x.needs), `${zone} from ${e.id}`); assert.ok(m.exits.some((x) => x.zone === zone));
    assert.ok(g.enemies.length >= 6 && g.enemies.length <= 34, `${g.enemies.length} enemies`);
    for (const n of g.enemies) { assert.equal(n.faction.id, ZONES[zoneAt(n.pos)].faction, `${n.squad.id} in ${zoneAt(n.pos)}`); assert.ok(dist(n.pos, e.pos) > 18); }
    for (const x of m.exits) if (x.needs?.kind === 'key') assert.ok(g.enemies.some((n) => n.key === (x.needs as { item: string }).item), `nobody carries the key for ${x.id}`);
  }
});

test('closed gates keep the locked zones out of reach, and opening them lets the player through', () => {
  const some = (z: ZoneId): V3 => places.find((p) => p.zone === z)!.centre, reach = (g: GameSim, p: V3): boolean => { const a = g.nav.path(level.spawn.pos, g.nav.pos(g.nav.nearest(p))); return !!a && dist(a[a.length - 1], p) < 4; };
  const shut = sim({ zones: ['forest', 'downtown'] }), open = sim();
  for (const z of ALL_ZONES) assert.equal(reach(open, some(z)), true, `${z} open`);
  assert.equal(reach(shut, some('forest')), true); assert.equal(reach(shut, some('industrial')), false); assert.equal(reach(shut, some('underground')), false);
  assert.equal(shut.gates.length, 2); assert.ok(shut.gates.every((q) => !q.open));
});

test('every conditional way out can be opened by its own condition and not before', () => {
  for (const x of level.extractions!.filter((e) => e.needs)) {
    const g = sim({ mission: { contract: contract(x.zone!), entry: level.entries!.find((e) => dist2d(e.pos, x.pos) > 30)!.id }, enemies: false }), m = g.mission!;
    if (!m.exits.includes(x)) { m.exits.push(x); (m as unknown as { addLock(e: typeof x): void }).addLock(x); }
    put(g, x.pos); steps(g, 11); assert.equal(m.outcome, null, `${x.id} let the player out for nothing`);
    const n = x.needs!;
    if (n.kind !== 'power') { use(g, `exit:${x.id}`); assert.equal(m.isOpen(x), false, `${x.id} without paying`); if (n.kind === 'key') g.player.carry.give(n.item); else g.player.carry.give('cash', n.notes); }
    use(g, `exit:${x.id}`); assert.equal(m.isOpen(x), true, x.id);
    put(g, x.pos); steps(g, 11); assert.equal(m.outcome, 'extracted', x.id);
  }
});

test('every record and every transmitter spot can be reached and used', () => {
  for (const p of places) for (const type of ['search', 'signal'] as const) {
    const n = type === 'search' ? recordsOf(p).length : p.signals?.length ?? 0;
    for (let i = 0; i < n; i++) {
      const c = { ...contract(p.zone!, type), place: p.id, spots: [i] }, g = sim({ mission: { contract: c, entry: level.entries![0].id }, enemies: false });
      if (type === 'signal') { put(g, p.signals![i].pos); const near = g.mission!.signal()!; put(g, level.entries![0].pos); assert.ok(near > 0.8 && g.mission!.signal()! < near); }
      use(g, type === 'search' ? 'record:0' : 'transmitter', 6); assert.ok(g.mission!.primaryDone(), `${type} ${i} at ${p.id}`);
    }
  }
});

test('the goods lift carries the player down and up, and keeps its gates shut while it moves', () => {
  const g = sim(), l = g.lifts[0]; at(g, { x: LIFT.x, y: LIFT.high, z: LIFT.z }); steps(g, 0.5); assert.ok(l.aboard(g.player.pos));
  l.send('low'); let fell = 0; steps(g, 12, {}, () => { if (l.moving && l.y < l.def.high - 0.2) { assert.ok(l.gates.high < 0.5 && l.gates.low < 0.5); fell = Math.max(fell, Math.abs(g.player.pos.y - l.y)); } });
  assert.ok(fell < 0.1, `player off the floor by ${fell}`); assert.ok(Math.abs(g.player.pos.y - LIFT.low) < 0.1 && l.gates.low === 1 && l.gates.high === 0); assert.equal(g.player.health, 100);
  g.player.yaw = 0; steps(g, 2.5, { forward: -1 }); assert.ok(!l.aboard(g.player.pos) && g.player.pos.z > LIFT.z + 2, 'can walk out');
  at(g, { x: LIFT.x, y: LIFT.low, z: LIFT.z }); steps(g, 0.3); l.send('high'); steps(g, 12); assert.ok(Math.abs(g.player.pos.y - LIFT.high) < 0.1);
  assert.equal(sim({ zones: ['forest', 'downtown'] }).lifts[0].powered, false);
});

test('factions fight each other, but never their own', () => {
  const g = sim({ seed: 4 }), y = level.spawn.pos; put(g, y); g.player.dead = false; g.player.health = 1e6;
  const spots = g.nav.within(g.nav.pos(g.nav.nearest({ x: 0, y: 0, z: 0 })), 22, 9).map((n) => g.nav.pos(n));
  const a = [0, 1, 2].map((i) => enemy(g, 'ashline', 'soldier', { x: spots[0].x + i, y: 0, z: spots[0].z })), b = [0, 1, 2].map((i) => enemy(g, 'hollow', 'soldier', { x: spots[0].x + i, y: 0, z: spots[0].z + 9 }, 0));
  a.forEach((e) => { e.yaw = Math.PI; }); at(g, g.nav.pos(g.nav.nearest({ x: spots[0].x + 45, y: 0, z: spots[0].z }))); (g as unknown as { factions: number }).factions = 2;
  const by = new Map<number, Enemy>(g.enemies.map((e) => [e.id, e])); let cross = 0;
  steps(g, 40, {}, () => { for (const e of g.events) if (e.type === 'hit' && e.attacker > 0 && e.victim > 0) { assert.notEqual(by.get(e.attacker)!.faction, by.get(e.victim)!.faction); cross++; } });
  assert.ok(cross > 0, 'nobody was hit'); assert.ok([...a, ...b].some((e) => e.dead)); assert.equal(g.kills, 0, 'kills by others do not count');
});

test('a heavy shrugs off fire from the front and goes down quickly from behind', () => {
  const rounds = (yaw: number, zone: 'torso' | 'limb'): number => { const g = sim(), e = enemy(g, 'meridian', 'heavy', { x: 0, y: 0, z: 0 }, 0); let n = 0; while (!e.dead && n < 60) { e.yaw = yaw; e.hurt(32, zone, { x: 0, y: 0, z: 1 }); n++; } return n; };
  // Facing -Z with rounds flying towards +Z is a hit in front.
  const front = rounds(0, 'torso'), back = rounds(Math.PI, 'torso'), legs = rounds(0, 'limb');
  assert.ok(back <= 3, `${back} rounds in the back`); assert.ok(front >= 7 && front <= 18, `${front} rounds in front`); assert.ok(legs < front, `${legs} rounds in the legs`);
});

test('an alarm brings help from out of sight, only as often as the zone allows, and can be prevented', () => {
  const g = sim({ seed: 7 }), zone: ZoneId = 'industrial', panel = level.alarms!.find((a) => a.zone === zone)!; put(g, panel.pos); g.player.health = 1e6;
  const s = new Squad('works', 'meridian', zone), before = g.response.left(s); assert.ok(before > 0);
  for (let i = 0; i < before; i++) { g.response.raise(s, g.player.pos, 'radio', g.player.pos); const n = g.enemies.length; let seen = false; steps(g, 30, {}, () => { for (const e of g.enemies.slice(n)) if (e.body.vel.x === 0 && dist(e.pos, g.player.pos) < 24) seen = true; }); assert.ok(g.enemies.length > n, 'nobody came'); assert.equal(seen, false); }
  const n = g.enemies.length; g.response.raise(s, g.player.pos, 'radio', g.player.pos); steps(g, 20); assert.equal(g.enemies.length, n, 'the zone ran out of people');
  const h = sim(); use(h, `alarm:${panel.id}`); assert.equal(h.response.panelNear({ ...panel.pos, y: panel.pos.y - 1.35 }, 2), null, 'the panel is dead');
});

test('a radio call takes time and stops when the caller is hit', () => {
  for (const hit of [false, true]) {
    const g = sim({ seed: 3 }), s = new Squad('post', 'hollow', 'forest'), c = level.places!.find((p) => p.zone === 'forest')!.centre; at(g, g.nav.pos(g.nav.nearest({ x: c.x + 30, y: 0, z: c.z }))); g.player.health = 1e6;
    const e = enemy(g, 'hollow', 'soldier', c, 0, 'forest', s); s.caller = e; e.summon(g.player.pos); const left = g.response.left(s); let raised = false, called = false, stopped = false;
    for (let i = 0; i < 60 * 60 && !raised && !stopped; i++) {
      e.health = 1e5; e.known = { pos: { ...g.player.pos }, time: g.time, error: 1, seen: false, who: g.player }; if (e.awareness !== 'combat') { e.awareness = 'combat'; }
      g.update(DT, idleInput()); for (const q of g.events) if (q.type === 'alarm') { if (q.phase === 'calling') called = true; if (q.phase === 'raised') raised = true; if (q.phase === 'stopped') stopped = true; }
      if (called && hit && (e as unknown as { taskT: number }).taskT > 1) e.hurt(5, 'limb', { x: 0, y: 0, z: 1 }); g.events.length = 0;
    }
    assert.ok(called, 'nobody called'); assert.equal(raised, !hit); assert.equal(g.response.left(s), hit ? left : left - 1);
  }
});

test('weather, darkness and the flashlight change how soon the player is noticed', () => {
  const time = (condition: 'dusk' | 'fog' | 'night', torch: boolean): number => {
    const g = sim({ seed: 2, condition, light: { sample: () => (condition === 'night' ? [0.01, 0.01, 0.015] : [0.25, 0.25, 0.25]) } }), e = enemy(g, 'ashline', 'soldier', { x: 0, y: 0, z: 0 });
    const far = g.nav.within(e.pos, 30, 3).map((n) => g.nav.pos(n)).filter((p) => dist2d(p, e.pos) > 20 && dist2d(p, e.pos) < 26 && Math.abs(p.y - e.pos.y) < 0.3 && g.world.clear({ ...e.pos, y: e.pos.y + 1.6 }, { ...p, y: p.y + 1.2 }, 2))[0]; assert.ok(far);
    at(g, { ...far }); g.player.torch = torch; e.yaw = yawOf(sub(far, e.pos)); const look = e.yaw;
    for (let i = 0; i < 60 * 20; i++) { e.yaw = look; g.update(DT, idleInput()); g.events.length = 0; if (e.awareness === 'combat') return g.time; } return 99;
  };
  const day = time('dusk', false), night = time('night', false), lit = time('night', true), fog = time('fog', false);
  assert.ok(night > day * 1.3, `night ${night} day ${day}`); assert.ok(lit < night * 0.8, `torch ${lit} dark ${night}`); assert.ok(fog > day, `fog ${fog} day ${day}`);
});

test('documents stay known after death, and older saves still load', () => {
  const p = Profile.fresh(5, places.filter((q) => q.zone === 'downtown' || q.zone === 'forest')); p.accepted = p.contracts[0].id; const g = sim({ mission: p.deploy(level.entries![0].id)!, enemies: false, carry: p.carry });
  for (const d of level.docs!) { use(g, `doc:${d.doc}`, 0.1); assert.ok(g.read.has(d.doc), d.doc); p.learn(d.doc); }
  assert.equal(p.learn(level.docs![0].doc), false); g.player.dead = true; steps(g, 0.1); p.settle(g, places); const q = Profile.unpack(JSON.parse(JSON.stringify(p.pack())), places);
  assert.equal(q.docs.length, level.docs!.length); assert.equal(q.forecast, p.forecast);
  const old = JSON.parse(JSON.stringify(p.pack())); old.version = 1; delete old.docs; delete old.unlocked; delete old.forecast; const r = Profile.unpack(old, places); assert.deepEqual(r.docs, []); assert.deepEqual(r.zones(), ['forest', 'downtown']); assert.deepEqual(r.zones(true), ALL_ZONES);
});

test('enemies can take the key off nobody but a body: it is in the loot', () => {
  const g = sim(), e = enemy(g, 'hollow', 'guard', { x: 0, y: 0, z: 0 }); e.key = 'keyHollow'; e.hurt(500, 'head', { x: 0, y: 0, z: 1 });
  const body = (g as unknown as { body(e: Enemy): { grid: { items: { id: string }[] } } }).body(e); assert.ok(body.grid.items.some((i) => i.id === 'keyHollow')); assert.equal(makeItem('keyHollow').n, 1);
});
