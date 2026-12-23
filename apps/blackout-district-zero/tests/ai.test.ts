import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TIERS } from '../src/data/enemies.ts';
import { buildYard } from '../src/levels/yard.ts';
import { Enemy } from '../src/sim/ai/enemy.ts';
import { glimpse, sightGain } from '../src/sim/ai/senses.ts';
import { Squad } from '../src/sim/ai/squad.ts';
import { GameSim } from '../src/sim/game.ts';
import { idleInput } from '../src/sim/player.ts';

const DT = 1 / 60;
function arena(tier: 'guard' | 'soldier', at: [number, number], yaw: number, player: [number, number]): { g: GameSim; e: Enemy } {
  const g = new GameSim(buildYard(), { seed: 3, enemies: false });
  const squad = new Squad('test');
  g.squads.push(squad);
  const e = new Enemy(g, 500, squad, { tier, pos: { x: at[0], y: 0, z: at[1] }, yaw, route: [{ x: at[0], y: 0, z: at[1] }], weapon: 'ar6' });
  g.enemies.push(e);
  g.player.body.pos = { x: player[0], y: 0, z: player[1] };
  return { g, e };
}
const run = (g: GameSim, s: number, input = idleInput(), each?: () => void): void => { for (let t = 0; t < s; t += DT) { g.update(DT, input); each?.(); } };

test('sight builds up with distance, light, stance and movement', () => {
  const base = { eye: { x: 0, y: 1.6, z: 0 }, lookYaw: 0, target: { pos: { x: 0, y: 0, z: -20 }, yaw: 0, crouch: 0, lean: 0 }, targetSpeed: 3.5, fraction: 1, light: 0.8 };
  const v = sightGain(TIERS.soldier, base);
  assert.ok(v > 0);
  assert.ok(sightGain(TIERS.soldier, { ...base, target: { ...base.target, pos: { x: 0, y: 0, z: -40 } } }) < v);
  assert.ok(sightGain(TIERS.soldier, { ...base, light: 0.1 }) < v * 0.6);
  assert.ok(sightGain(TIERS.soldier, { ...base, target: { ...base.target, crouch: 1 } }) < v);
  assert.ok(sightGain(TIERS.soldier, { ...base, targetSpeed: 0 }) < v);
  assert.equal(sightGain(TIERS.soldier, { ...base, lookYaw: Math.PI }), 0, 'nothing behind the back');
  assert.equal(sightGain(TIERS.soldier, { ...base, fraction: 0 }), 0, 'nothing without line of sight');
  assert.ok(sightGain(TIERS.guard, base) < v, 'guards are slower than soldiers');
});

test('an enemy facing the player notices, warns allies and shoots', () => {
  const { g, e } = arena('soldier', [-22, -4], Math.PI / 2 * -1, [-10, 0]);
  const lines: string[] = [];
  let shots = 0;
  run(g, 6, idleInput(), () => { for (const v of g.events) { if (v.type === 'callout') lines.push(v.line); if (v.type === 'shot') shots++; } g.events = []; });
  assert.equal(e.awareness, 'combat');
  assert.ok(lines.includes('contact'), `heard ${lines}`);
  assert.ok(shots > 0);
});

test('the first burst at an unaware player is a warning', () => {
  for (const seed of [1, 2, 3]) {
    const { g, e } = arena('soldier', [-22, 0], -Math.PI / 2, [-8, 0]);
    for (let i = 0; i < seed * 7; i++) g.rng.next();
    let shots = 0;
    while (shots < 2 && g.time < 10) { g.update(DT, idleInput()); shots += g.events.filter((v) => v.type === 'shot').length; g.events = []; }
    assert.ok(e.awareness === 'combat' && shots >= 2);
    assert.equal(g.player.health, 100, 'opening rounds miss');
  }
});

test('walls block sight completely but let sound through', () => {
  // Player inside the armoury, enemy outside behind the concrete wall.
  const { g, e } = arena('soldier', [-24, 27], Math.PI / 2, [-30, 27]);
  let saw = false;
  run(g, 5, idleInput(), () => { saw ||= e.sees; });
  assert.equal(saw, false);
  assert.equal(e.awareness, 'unaware', 'a silent player behind a wall goes unnoticed');
  g.update(DT, { ...idleInput(), firePressed: true });
  run(g, 0.5);
  assert.notEqual(e.awareness, 'unaware', 'a gunshot is heard through the wall');
  assert.equal(e.sees, false);
  assert.ok(Math.hypot(e.known!.pos.x - g.player.pos.x, e.known!.pos.z - g.player.pos.z) > 0.05, 'the position is only approximate');
});

test('crouch-walking is quieter than running', () => {
  const heard = (input: Partial<ReturnType<typeof idleInput>>): boolean => {
    const { g, e } = arena('guard', [-10, 14], 0, [-10, 21.6]);
    g.player.yaw = -Math.PI / 2;
    run(g, 1.6, { ...idleInput(), forward: 1, ...input });
    return e.awareness !== 'unaware';
  };
  assert.equal(heard({ crouch: true }), false);
  assert.equal(heard({ sprint: true }), true);
});

test('losing sight leads to a search at the last known position, then back to patrol', () => {
  const { g, e } = arena('guard', [-22, 0], -Math.PI / 2, [-10, 0]);
  run(g, 3);
  assert.equal(e.awareness, 'combat');
  // Teleport out of the area entirely.
  g.player.body.pos = { x: 33, y: 0.05, z: -20 }; g.player.health = 100;
  const states = new Set<string>();
  run(g, 100, idleInput(), () => { states.add(e.awareness); });
  assert.ok(states.has('searching'), 'searched');
  assert.equal(e.awareness, 'unaware', 'gave up and went back');
});

test('an enemy never starts seeing the player without a clear line of sight', () => {
  let checks = 0;
  for (const seed of [11, 12, 13]) {
    const g = new GameSim(buildYard(), { seed });
    g.player.body.pos = { x: -2, y: 0, z: 2 };
    for (let t = 0; t < 60; t += DT) {
      g.player.health = 100; g.player.look(0.02, 0);
      const before = g.enemies.map((e) => ({ eye: e.eye(), sees: e.sees }));
      g.update(DT, { ...idleInput(), forward: Math.sin(t) > 0 ? 1 : 0, right: Math.cos(t * 0.7) });
      g.enemies.forEach((e, i) => {
        // The look happened this frame, from where the enemy stood before moving.
        if (!e.sees || before[i].sees) return;
        checks++;
        assert.ok(glimpse(g.world, before[i].eye, g.player.pose).fraction > 0, 'saw the player through a wall');
      });
    }
  }
  assert.ok(checks > 15, `only ${checks} sightings`);
});

test('advancing on a hidden player gains ground, one squad member at a time', () => {
  const gains: number[] = [], places = [{ show: [-20, 10], hide: [-28.6, 14] }, { show: [-20, 2], hide: [-22, -14] }, { show: [16, 14], hide: [24, 26] }];
  for (const p of places) for (let seed = 1; seed <= 8; seed++) {
    const g = new GameSim(buildYard(), { seed, enemies: false }), squad = new Squad('push'), from = new Map<Enemy, number>();
    g.squads.push(squad);
    for (const [i, x] of [-6, -2, 4].entries()) g.enemies.push(new Enemy(g, 500 + i, squad, { tier: 'soldier', pos: { x, y: 0, z: 12 }, yaw: Math.atan2(-(p.show[0] - x), -(p.show[1] - 12)), route: [{ x, y: 0, z: 12 }], weapon: 'ar6' }));
    // The player shows up, then hides and stays there.
    g.player.body.pos = { x: p.show[0], y: 0, z: p.show[1] };
    run(g, 1.6); g.player.dead = false;
    g.player.body.pos = { x: p.hide[0], y: 0, z: p.hide[1] };
    run(g, 20, idleInput(), () => {
      g.player.health = 100;
      assert.ok(g.enemies.filter((e) => e.task === 'advance').length <= 1, 'one at a time');
      for (const e of g.enemies) {
        const d = Math.hypot(e.pos.x - p.hide[0], e.pos.z - p.hide[1]), a = from.get(e);
        if (e.task === 'advance') { if (a === undefined) from.set(e, d); } else if (a !== undefined) { gains.push(a - d); from.delete(e); }
      }
    });
  }
  gains.sort((a, b) => a - b);
  console.log(`${gains.length} advances, median gain ${gains[gains.length >> 1].toFixed(1)} m`);
  assert.ok(gains.length >= 5 && gains[gains.length >> 1] >= 3);
});
