import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLAYER } from '../src/data/balance.ts';
import { WEAPONS, type WeaponId } from '../src/data/weapons.ts';
import { buildYard } from '../src/levels/yard.ts';
import { loadedRounds, makeMag, makeWeapon } from '../src/sim/armoury.ts';
import { damageAt, penetrate } from '../src/sim/ballistics.ts';
import { GameSim } from '../src/sim/game.ts';
import { magItem } from '../src/sim/inventory.ts';
import { type PlayerInput, idleInput } from '../src/sim/player.ts';

const DT = 1 / 120;
function range(weapon: WeaponId, mags = 3): GameSim {
  const g = new GameSim(buildYard(), { seed: 7, enemies: false });
  const h = g.player.hands, slot = WEAPONS[weapon].slot === 'primary' ? 0 : 2;
  for (const m of h.carry.mags()) h.carry.detach(m);
  h.give(makeWeapon(weapon), slot);
  if (WEAPONS[weapon].reload.type === 'tube') h.carry.give('12ga', mags * 4); else for (let i = 0; i < mags; i++) h.carry.stow(magItem(makeMag(weapon)));
  h.begin(slot);
  g.player.body.pos = { x: -34, y: 0, z: 14 }; g.player.yaw = 0;
  run(g, 1.2);
  return g;
}
function run(g: GameSim, seconds: number, input: Partial<PlayerInput> = {}, first: Partial<PlayerInput> = {}): void {
  for (let i = 0, n = Math.round(seconds / DT); i < n; i++) g.update(DT, { ...idleInput(), ...input, ...(i === 0 ? first : {}) });
}

test('time to kill matches the brief: 1-2 rifle hits to the head, 3-5 to an unarmoured torso', () => {
  const d = WEAPONS.ar6;
  for (const m of [5, 30, 60]) {
    const head = Math.ceil(100 / damageAt(d, m, 1, 'head')), torso = Math.ceil(100 / damageAt(d, m, 1, 'torso'));
    assert.ok(head >= 1 && head <= 2, `${head} head hits at ${m} m`);
    assert.ok(torso >= 3 && torso <= 5, `${torso} torso hits at ${m} m`);
  }
});

test('rate of fire is exact and does not depend on frame rate', () => {
  for (const dt of [1 / 30, 1 / 60, 1 / 144]) for (const id of ['ar6', 'vesk9'] as const) {
    const g = range(id);
    g.player.hands.weapon!.mag!.capacity = 500; g.player.hands.weapon!.mag!.rounds = 500;
    const before = g.shotsFired;
    for (let t = 0; t < 4; t += dt) g.update(dt, { ...idleInput(), fire: true });
    const rpm = (g.shotsFired - before) * 15;
    assert.ok(Math.abs(rpm - WEAPONS[id].rpm) < WEAPONS[id].rpm * 0.05, `${id} at ${Math.round(1 / dt)} fps fired ${rpm} rpm`);
  }
});

test('tactical reload keeps the chambered round and the partly used magazine', () => {
  const g = range('ar6'), h = g.player.hands;
  run(g, 0.5, { fire: true });
  const left = loadedRounds(h.weapon!);
  assert.ok(left < 31 && left > 20);
  run(g, 2.4, {}, { reload: true });
  assert.equal(loadedRounds(h.weapon!), 31);
  assert.equal(h.mags.length, 3);
  assert.deepEqual(h.mags.map((m) => m.rounds).sort((a, b) => a - b), [left - 1, 30, 30]);
});

test('empty reload takes longer, chambers a round and pockets the empty magazine', () => {
  const g = range('ar6'), h = g.player.hands;
  run(g, 3.2, { fire: true });
  assert.equal(loadedRounds(h.weapon!), 0);
  run(g, 2.4, {}, { reload: true });
  assert.equal(h.state as string, 'reload', 'still reloading after the tactical time');
  run(g, 0.7);
  assert.equal(h.state as string, 'ready');
  assert.equal(loadedRounds(h.weapon!), 30);
  assert.deepEqual(h.mags.map((m) => m.rounds).sort((a, b) => a - b), [0, 30, 30]);
});

test('rounds are conserved when a reload is interrupted by switching', () => {
  const g = range('ar6'), h = g.player.hands;
  run(g, 0.4, { fire: true });
  const total = (): number => loadedRounds(h.slots[0]!) + h.mags.filter((m) => m.weapon === 'ar6').reduce((n, m) => n + m.rounds, 0) + (h.incoming?.rounds ?? 0);
  const before = total();
  run(g, 1.0, {}, { reload: true });
  run(g, 1.2, {}, { slot: 2 });
  assert.equal(h.active, 2);
  assert.equal(total(), before);
  assert.equal(h.slots[0]!.mag, null, 'the old magazine had already left the weapon');
  run(g, 1.2, {}, { slot: 0 });
  run(g, 2.2, {}, { reload: true });
  assert.equal(total(), before);
  assert.ok(h.slots[0]!.mag);
});

test('the shotgun loads shell by shell, stops to fire, and pumps between shots', () => {
  const g = range('brack12'), h = g.player.hands;
  for (let i = 0; i < 4; i++) run(g, 0.9, { fire: true }, { firePressed: true });
  assert.equal(g.shotsFired, 4);
  const before = loadedRounds(h.weapon!), shells = h.shells;
  run(g, 1.4, {}, { reload: true });
  assert.ok(h.state === 'shell');
  run(g, 0.9, {}, { firePressed: true });
  // One click both stops the loading and fires.
  assert.equal(g.shotsFired, 5);
  const added = loadedRounds(h.weapon!) - before + 1;
  assert.ok(added >= 1 && added < 4, `loaded ${added}`);
  assert.equal(h.shells, shells - added);
  assert.equal(h.state, 'ready');
  run(g, 0.6);
  run(g, 0.3, {}, { firePressed: true });
  assert.equal(g.shotsFired, 6);
});

test('recoil climbs in a repeatable pattern and partly settles', () => {
  const climb = (id: WeaponId): { peak: number; rest: number } => {
    const g = range(id); let peak = 0;
    for (let i = 0; i < 100; i++) { g.update(DT, { ...idleInput(), fire: true, ads: true, firePressed: i % 40 === 0 }); peak = Math.max(peak, g.player.pitch); }
    run(g, 1.2, { ads: true });
    return { peak, rest: g.player.pitch };
  };
  const ar = climb('ar6'), smg = climb('vesk9'), gun = climb('brack12');
  assert.ok(ar.peak > smg.peak * 1.1, 'the rifle climbs more than the SMG');
  assert.ok(gun.peak > 0.045, 'the shotgun jumps hard');
  assert.ok(ar.rest < ar.peak && ar.rest > 0, 'recoil settles partly');
});

test('spread tightens when aiming and widens when moving', () => {
  const g = range('ar6'), h = g.player.hands, w = h.weapon!;
  const still = { speed: 0, crouch: 0, airborne: false };
  const hip = h.spread(w, still);
  run(g, 0.5, { ads: true });
  assert.equal(h.ads, 1);
  assert.ok(h.spread(w, still) < hip * 0.1);
  assert.ok(h.spread(w, { ...still, speed: 3.5 }) > h.spread(w, still) * 3);
  assert.ok(h.spread(w, { ...still, crouch: 1 }) < h.spread(w, still));
});

test('bullets pass wood, plaster and sheet metal but not concrete, brick or steel', () => {
  assert.ok(penetrate('plaster', 0.14, 1, 1) > 0.5);
  assert.ok(penetrate('sheet', 0.09, 1, 1) > 0.3);
  assert.ok(penetrate('wood', 0.05, 1, 1) > 0.7);
  assert.equal(penetrate('plaster', 0.14, WEAPONS.brack12.pen, 1), 0);
  for (const s of ['concrete', 'brick', 'steel', 'asphalt'] as const) assert.equal(penetrate(s, 0.01, 1, 1), 0);
});

test('no single shot kills a healthy player, and armour absorbs damage until it is gone', () => {
  const g = new GameSim(buildYard(), { seed: 1, enemies: false }), p = g.player;
  p.vest = 0;
  for (let i = 0; i < 9; i++) p.hurt(40, 'head', 1, 5, { x: 0, y: 0, z: 1 }, 2);
  assert.equal(p.dead, false);
  assert.ok( Math.abs(p.health - (100 - PLAYER.maxShotDamage)) < 1e-6);
  p.health = 100; p.vest = 90;
  const a = p.hurt(34, 'torso', 2, 5, { x: 0, y: 0, z: 1 }, 2);
  assert.ok(a.armoured && Math.abs(a.dealt - 17) < 1e-6 && p.vest < 90);
  while (p.vest > 0) { p.health = 100; p.hurt(34, 'torso', 3 + p.vest, 5, { x: 0, y: 0, z: 1 }, 2); }
  p.health = 100;
  assert.equal(p.hurt(34, 'torso', 999, 5, { x: 0, y: 0, z: 1 }, 2).dealt, 34);
});

test('a healing key pressed while the hands are busy is remembered for a moment', () => {
  const g = range('tarnp9'), p = g.player, h = p.hands; p.health = 40; p.bleeding = true;
  run(g, 2.4, {}, { bandage: true }); let n = 0; while (h.state === 'use' && n++ < 200) run(g, 1 / 60);
  assert.equal(h.state, 'draw'); run(g, 0.05, {}, { medkit: true }); run(g, 5.5); assert.ok(p.health > 90 && h.supplies.medkit === 0, `health ${p.health}`);
});

test('bandage and medkit take time, can be interrupted and are used only when finished', () => {
  const g = range('tarnp9'), p = g.player, h = p.hands;
  p.health = 30; p.bleeding = true;
  run(g, 1, {}, { bandage: true });
  assert.equal(h.state, 'use');
  run(g, 0.1, {}, { firePressed: true });
  assert.ok(h.state !== 'use' && p.bleeding && h.supplies.bandage === 3, 'interrupted treatment costs nothing');
  run(g, 0.6);
  run(g, 3.2, {}, { bandage: true });
  assert.equal(p.bleeding, false);
  assert.equal(h.supplies.bandage as number, 2);
  const before = p.health;
  run(g, 5.4, {}, { medkit: true });
  assert.ok(p.health > before + 50 && h.supplies.medkit === 0);
});

test('steel targets report hits', () => {
  const g = range('ar6');
  // Plate 0 stands at (-36.2, 9), plate 2 at (-34.4, -1).
  const eye = g.player.eye(), to = { x: -34.4 - eye.x, y: 1.35 - eye.y, z: -1 - eye.z };
  g.player.yaw = Math.atan2(-to.x, -to.z); g.player.pitch = Math.atan2(to.y, Math.hypot(to.x, to.z));
  run(g, 0.6, { ads: true });
  g.events = [];
  run(g, 0.2, { ads: true }, { firePressed: true });
  assert.ok(g.events.some((e) => e.type === 'target'), 'the plate rang');
});
