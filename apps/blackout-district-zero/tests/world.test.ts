import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildYard } from '../src/levels/yard.ts';
import { buildHideout } from '../src/levels/hideout.ts';
import { BULLET, CollisionWorld, MOVE, SIGHT } from '../src/sim/collision.ts';
import { GameSim } from '../src/sim/game.ts';
import { idleInput } from '../src/sim/player.ts';

const ALL = MOVE | SIGHT | BULLET;
const flat = (): CollisionWorld => {
  const w = new CollisionWorld();
  w.add({ x: 0, y: -0.5, z: 0, hx: 20, hy: 0.5, hz: 20, flags: ALL, surface: 'concrete' });
  return w;
};

test('rays hit rotated boxes with the right distance, normal and thickness', () => {
  const w = flat();
  w.add({ x: 0, y: 1, z: -5, hx: 1, hy: 1, hz: 0.1, yaw: Math.PI / 4, flags: ALL, surface: 'wood' });
  w.build();
  const h = w.raycast({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: -1 }, 50, ALL)!;
  assert.ok(Math.abs(h.t - (5 - 0.1 * Math.SQRT2)) < 1e-6);
  assert.ok(Math.abs(h.tExit - h.t - 0.2 * Math.SQRT2) < 1e-6);
  assert.ok(Math.abs(h.nz - Math.SQRT1_2) < 1e-6);
  assert.equal(w.raycast({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }, 50, ALL), null);
});

test('masks separate movement, sight and bullets', () => {
  const w = flat();
  w.add({ x: 0, y: 1, z: -3, hx: 2, hy: 1, hz: 0.02, flags: MOVE | BULLET, surface: 'glass' });
  w.build();
  const a = { x: 0, y: 1, z: 0 }, b = { x: 0, y: 1, z: -6 };
  assert.equal(w.clear(a, b, SIGHT), true);
  assert.equal(w.clear(a, b, BULLET), false);
});

test('a body climbs steps, stops at walls and cannot be pushed through them', () => {
  const w = flat();
  for (let i = 0; i < 6; i++) w.add({ x: 0, y: 0.09 * (i + 1), z: -2 - i * 0.3, hx: 1, hy: 0.09 * (i + 1), hz: 0.15, flags: ALL, surface: 'concrete' });
  w.add({ x: 0, y: 2, z: -3.9, hx: 3, hy: 2, hz: 0.1, flags: ALL, surface: 'brick' });
  w.build();
  const body = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: -5 }, radius: 0.3, height: 1.8, grounded: true, surface: 'concrete' as const };
  let top = 0;
  for (let i = 0; i < 200; i++) { body.vel.z = -5; w.moveBody(body, 1 / 60, 17, 0.44); top = Math.max(top, body.pos.y); }
  assert.ok(top > 1.0, `climbed to ${top}`);
  assert.ok(body.pos.z > -3.55, `stopped at ${body.pos.z}`);
});

test('every patrol point, station and weapon in the yard is reachable from the start', () => {
  const level = buildYard();
  const g = new GameSim(level, { seed: 1, enemies: false });
  for (const [i, grp] of level.groups.entries()) for (const [j, route] of grp.routes.entries()) for (const p of route) {
    const node = g.nav.nearest(p), q = g.nav.pos(node);
    assert.ok(Math.hypot(q.x - p.x, q.z - p.z) < 0.7 && Math.abs(q.y - p.y) < 0.5, `group ${i} route ${j} point ${JSON.stringify(p)} is off the grid, nearest ${JSON.stringify(q)}`);
    assert.ok(g.nav.path(level.spawn.pos, p), `no path to ${JSON.stringify(p)}`);
  }
  for (const s of [...level.stations.map((x) => x.pos), ...level.weapons.map((x) => x.pos)]) {
    const q = g.nav.pos(g.nav.nearest({ x: s.x, y: 0.05, z: s.z }));
    assert.ok(Math.hypot(q.x - s.x, q.z - s.z) < 1.5, `station out of reach at ${JSON.stringify(s)}`);
  }
  assert.ok(g.nav.cover.length > 300, `only ${g.nav.cover.length} cover spots`);
});

test('every station in the shelter can be walked to and looked at', () => {
  const level = buildHideout(), g = new GameSim(level, { seed: 1, enemies: false });
  for (const s of level.stations) {
    const n = g.nav.nearest({ x: s.pos.x, y: 0.05, z: s.pos.z }), q = g.nav.pos(n); assert.ok(g.nav.path(level.spawn.pos, q), s.id);
    assert.ok(Math.hypot(q.x - s.pos.x, q.z - s.pos.z) < 1.7, `${s.id} out of reach`);
  }
});

test('the player starts on open floor and can walk, crouch, sprint and tire', () => {
  const g = new GameSim(buildYard(), { seed: 1, enemies: false });
  const start = { ...g.player.pos };
  for (let i = 0; i < 60; i++) g.update(1 / 60, { ...idleInput(), forward: 1 });
  assert.ok(Math.hypot(g.player.pos.x - start.x, g.player.pos.z - start.z) > 1.5);
  for (let i = 0; i < 60; i++) g.update(1 / 60, { ...idleInput(), crouch: true });
  assert.equal(g.player.crouch, 1);
  g.player.body.pos = { x: -20, y: 0, z: 1 }; g.player.yaw = -Math.PI / 2;
  for (let i = 0; i < 60; i++) g.update(1 / 60, { ...idleInput(), forward: 1, sprint: true });
  assert.ok(g.player.sprinting && g.player.speed > 4.5 && g.player.stamina < 95);
});

test('the player vaults a sandbag wall and lands on the far side', () => {
  const g = new GameSim(buildYard(), { seed: 1, enemies: false });
  // Sandbags at (4.2, -7.4), facing north.
  g.player.body.pos = { x: 4.2, y: 0, z: -6.7 }; g.player.yaw = 0;
  g.update(1 / 60, { ...idleInput(), forward: 1 });
  g.update(1 / 60, { ...idleInput(), forward: 1, jump: true });
  assert.ok(g.player.vault, 'vault started');
  for (let i = 0; i < 70; i++) g.update(1 / 60, idleInput());
  assert.ok(!g.player.vault && g.player.pos.z < -7.7, `ended at ${g.player.pos.z}`);
});

test('stairs lead to the first floor of the registry and onto the mezzanine', () => {
  const g = new GameSim(buildYard(), { seed: 1, enemies: false });
  for (const [x, z, y0, top] of [[-2.5, -21.6, 0.1, 3.7], [35.6, -4, 0.05, 3.2]] as const) {
    g.player.body.pos = { x, y: y0, z }; g.player.yaw = 0; g.player.stamina = 100;
    for (let i = 0; i < 160; i++) g.update(1 / 60, { ...idleInput(), forward: 1 });
    assert.ok(Math.abs(g.player.pos.y - top) < 0.05, `reached ${g.player.pos.y}, expected ${top}`);
  }
});
