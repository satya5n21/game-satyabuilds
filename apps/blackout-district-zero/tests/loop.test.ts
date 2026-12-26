import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SaveBox, type Store, seal, unseal } from '../src/core/save.ts';
import type { V3 } from '../src/core/math.ts';
import { EXTRACT, OBJECTIVE_ITEM } from '../src/data/contracts.ts';
import { buildDowntown } from '../src/levels/downtown.ts';
import { generateContracts, validContract } from '../src/sim/contracts.ts';
import { GameSim } from '../src/sim/game.ts';
import { unpackCarry, packCarry } from '../src/sim/inventory.ts';
import { idleInput } from '../src/sim/player.ts';
import { Profile } from '../src/sim/profile.ts';

const level = buildDowntown(), places = level.places!;
const memory = (): Store & { data: Map<string, string> } => { const data = new Map<string, string>(); return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); }, removeItem: (k) => { data.delete(k); } }; };
const goTo = (g: GameSim, p: V3): void => { const q = g.nav.pos(g.nav.nearest(p)); Object.assign(g.player.pos, q); };
const run = (g: GameSim, seconds: number, input = idleInput()): void => { for (let i = 0; i < seconds * 60; i++) { g.update(1 / 60, i ? idleInput() : input); g.events.length = 0; } };
/** Accepts a contract of a type and deploys with a copy of the loadout, as the game does. */
function deploy(p: Profile, type?: string, enemies = false): GameSim {
  const c = p.contracts.find((x) => !type || x.type === type)!;
  p.accepted = c.id;
  const plan = p.deploy('north')!;
  return new GameSim(level, { seed: 5, enemies, mission: plan, carry: unpackCarry(JSON.parse(JSON.stringify(packCarry(p.carry)))) });
}
/** Takes the objective items the way a player does: stand next to them and interact. */
function fetch(g: GameSim): void {
  for (const x of g.pickups.filter((q) => q.item.id === OBJECTIVE_ITEM[g.mission!.contract.type])) {
    let ok = false;
    for (let a = 0; a < 12 && !ok; a++) {
      goTo(g, { x: x.pos.x + Math.cos(a) * 0.9, y: x.pos.y - 0.7, z: x.pos.z + Math.sin(a) * 0.9 });
      const e = g.player.eye(), dx = x.pos.x - e.x, dy = x.pos.y - e.y, dz = x.pos.z - e.z;
      g.player.yaw = Math.atan2(-dx, -dz); g.player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
      run(g, 0.05); run(g, 0.1, { ...idleInput(), interact: true });
      ok = !g.pickups.includes(x);
    }
    assert.ok(ok, `could not pick up ${x.item.id} at ${JSON.stringify(x.pos)}`);
  }
}

test('contract offers are always complete, valid and include an easy one', () => {
  for (let seed = 1; seed <= 400; seed++) for (const lv of [0, 20, 60]) {
    const c = generateContracts(seed, { halcyon: lv, relief: lv, desk: lv }, places);
    assert.equal(new Set(c.map((x) => x.client)).size, 3, `seed ${seed}: every client has work`);
    assert.equal(new Set(c.map((x) => x.id)).size, c.length);
    assert.ok(c.length >= 5 && c.some((x) => x.difficulty === 1) && new Set(c.map((x) => x.type)).size === 5, `seed ${seed}`);
    for (const x of c) assert.ok(validContract(JSON.parse(JSON.stringify(x)), places), `seed ${seed} ${x.id}`);
  }
});

test('every deployment offers enough ways out, none next to the entry, and enemies away from the start', () => {
  for (let seed = 1; seed <= 24; seed++) for (const e of level.entries!) {
    const c = generateContracts(seed, { halcyon: seed, relief: seed * 2, desk: seed * 3 }, places)[seed % 5], g = new GameSim(level, { seed, mission: { contract: c, entry: e.id } });
    assert.ok(g.mission!.exits.length >= 2);
    for (const x of g.mission!.exits) assert.ok(Math.hypot(x.pos.x - e.pos.x, x.pos.z - e.pos.z) > 25, `${e.id} to ${x.id}`);
    assert.ok(g.enemies.length >= 4 && g.enemies.length <= 16, `${g.enemies.length} enemies`);
    for (const n of g.enemies) assert.ok(Math.hypot(n.pos.x - e.pos.x, n.pos.z - e.pos.z) > 18, `${n.squad.id} starts too close to ${e.id}`);
    if (c.type === 'eliminate') assert.equal(g.enemies.filter((n) => n.title).length, 1);
  }
});

test('every objective spot can be picked up, and extracting with them completes the contract', () => {
  for (const place of places) for (let i = 0; i < place.items.length; i++) {
    const p = Profile.fresh(3, places), c = p.contracts.find((x) => x.type === 'intel')!;
    c.place = place.id; c.spots = [i];
    const g = deploy(p, 'intel'), money = p.money, xp = p.xp;
    fetch(g);
    assert.ok(g.mission!.primaryDone());
    goTo(g, g.mission!.exits[0].pos); run(g, EXTRACT.seconds - 0.5); assert.equal(g.mission!.outcome, null);
    run(g, 0.7); assert.equal(g.mission!.outcome, 'extracted');
    const r = p.settle(g, places);
    assert.equal(r.outcome, 'complete');
    assert.ok(p.money >= money + c.money && p.xp > xp && p.rep[c.client] > 0);
    assert.equal(p.carry.count('dossier'), 0, 'the client keeps the case');
    assert.ok(!p.contracts.some((x) => x.id === c.id), 'the finished contract is gone');
  }
});

test('leaving the extraction area resets the countdown', () => {
  const p = Profile.fresh(4, places), g = deploy(p), exit = g.mission!.exits[0].pos;
  goTo(g, exit); run(g, 8); goTo(g, { x: 0, y: 0, z: 0 }); run(g, 0.2); goTo(g, exit); run(g, 8);
  assert.equal(g.mission!.outcome, null);
  run(g, 2.2); assert.equal(g.mission!.outcome, 'extracted');
  const r = p.settle(g, places);
  assert.equal(r.outcome, 'incomplete'); assert.equal(r.money, 0); assert.ok(r.xp > 0 && r.kept);
  assert.ok(p.contract, 'an unfinished contract can be tried again');
});

test('killing the target completes an elimination', () => {
  const p = Profile.fresh(6, places), g = deploy(p, 'eliminate', true), boss = g.enemies.find((e) => e.title)!;
  assert.ok(!g.mission!.primaryDone());
  const shot = { id: 1, shotId: 1, owner: 0, def: g.player.hands.weapon!.def, travelled: 5 } as never;
  for (let i = 0; i < 12 && !boss.dead; i++) g.applyHit(boss.id, shot, 'torso', boss.eye(), { x: 0, y: 0, z: -1 }, 40);
  assert.ok(boss.dead && g.mission!.primaryDone());
  assert.ok(g.stashes.some((s) => s.name === boss.title && s.grid.items.some((i) => i.id === 'dogTag')));
});

test('dying and abandoning lose the loadout and nothing else', () => {
  for (const abandoned of [false, true]) {
    const p = Profile.fresh(7, places); p.money = 1234; p.xp = 300; p.rep.relief = 4;
    const stash = p.stash.items.length, g = deploy(p);
    if (!abandoned) { g.player.hurt(400, 'torso', 1, 5, { x: 0, y: 0, z: 1 }, 10); g.player.hurt(400, 'torso', 2, 5, { x: 0, y: 0, z: 1 }, 10); run(g, 0.1); assert.equal(g.mission!.outcome, 'died'); }
    const r = p.settle(g, places, abandoned);
    assert.equal(r.outcome, abandoned ? 'abandoned' : 'died');
    assert.ok(p.carry.empty()); assert.equal(p.stash.items.length, stash); assert.equal(p.money, 1234); assert.ok(p.xp >= 300); assert.equal(p.rep.relief, 4);
    assert.equal(p.drawKit(), null); assert.ok(p.carry.slots.sidearm && p.carry.count('bandage') === 1);
    assert.ok(p.sellable(p.carry.slots.sidearm!), 'issued kit cannot be sold');
  }
});

test('a save survives a round trip, and a deployment cut short gives the loadout back', () => {
  const store = memory(), box = new SaveBox(store, (v) => Profile.unpack(v, places)), p = Profile.fresh(8, places);
  p.money = 4321; p.xp = 777;
  const g = deploy(p); box.save(p.pack());
  // The deployment changes only its own copy of the loadout.
  g.player.carry.slots.primary1 = null;
  const q = box.load().value!;
  assert.ok(q.running && q.carry.slots.primary1?.id === 'vesk9');
  assert.deepEqual({ ...q.pack(), running: null }, JSON.parse(JSON.stringify({ ...p.pack(), running: null })));
});

test('a damaged save falls back to the backup and never throws', () => {
  const store = memory(), box = new SaveBox(store, (v) => Profile.unpack(v, places)), p = Profile.fresh(9, places), key = 'blackout-district-zero:save';
  p.money = 100; assert.ok(box.save(p.pack())); p.money = 200; assert.ok(box.save(p.pack()));
  assert.equal(box.load().value!.money, 200);
  const good = store.data.get(key)!;
  for (const bad of [good.slice(0, good.length / 2), good.replace('"money":200', '"money":900'), '', 'nonsense', seal({ hello: 1 }), seal(null)]) {
    store.data.set(key, bad); const r = box.load();
    assert.equal(r.value?.money, 100, bad.slice(0, 30)); assert.ok(r.damaged);
  }
  // Saving over a damaged file must not replace the good backup with it.
  store.data.set(key, 'nonsense'); box.save(p.pack()); store.data.set(key, 'nonsense'); assert.equal(box.load().value!.money, 100);
  store.data.set(`${key}-backup`, 'x'); assert.equal(box.load().value, null);
  assert.throws(() => unseal('BDZ1:00000000:{}'));
  const full: Store = { getItem: () => null, setItem: () => { throw new Error('full'); }, removeItem: () => {} };
  assert.equal(new SaveBox(full, (v) => v).save({}), false);
});

test('buying and selling move money and goods correctly', () => {
  const p = Profile.fresh(10, places), n = p.stash.items.filter((i) => i.id === 'medkit').length;
  p.money = 1000; const cost = p.price('medkit');
  assert.equal(p.buy('medkit'), null); assert.equal(p.money, 1000 - cost); assert.equal(p.stash.items.filter((i) => i.id === 'medkit').length, n + 1);
  const it = p.stash.items.find((i) => i.id === 'medkit')!, offer = p.offer(it);
  assert.ok(offer < cost); assert.equal(p.sell(it, p.stash), null); assert.equal(p.money, 1000 - cost + offer);
  p.money = 0; assert.ok(p.buy('medkit')); assert.equal(p.money, 0);
});
