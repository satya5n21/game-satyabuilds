import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { V3 } from '../src/core/math.ts';
import { buildDowntown } from '../src/levels/downtown.ts';
import { buildHideout } from '../src/levels/hideout.ts';
import type { LevelDef } from '../src/levels/types.ts';
import { SIGHT } from '../src/sim/collision.ts';
import { GameSim } from '../src/sim/game.ts';

/** Collects every problem so one run shows them all. */
function check(level: LevelDef, from: V3, points: { name: string; p: V3; reach: number; up: number; see?: boolean }[]): string[] {
  const g = new GameSim(level, { seed: 1, enemies: false }), bad: string[] = [];
  for (const { name, p, reach, up, see } of points) {
    // A place to stand within reach that can be walked to (and from which the thing can be seen).
    let ok = false, near = 9;
    for (let a = 0; a < 16 && !ok; a++) for (const d of [0, 0.4, 0.8, 1.15]) {
      if (d > reach) continue;
      for (const y of [0, -0.8, -1.3]) {
        const q = g.nav.pos(g.nav.nearest({ x: p.x + Math.cos(a * 0.3927) * d, y: p.y + y, z: p.z + Math.sin(a * 0.3927) * d }));
        const flat = Math.hypot(q.x - p.x, q.z - p.z), dy = p.y - q.y;
        near = Math.min(near, flat);
        if (flat > reach + 0.4 || dy < -0.5 || dy > up) continue;
        if (see && !g.world.clear({ x: q.x, y: q.y + 1.6, z: q.z }, p, SIGHT)) continue;
        if (g.nav.path(from, q)) { ok = true; break; }
      }
      if (ok) break;
    }
    if (!ok) bad.push(`${name} at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)} (nearest floor ${near.toFixed(2)} m)`);
  }
  return bad;
}

test('everything Downtown can be reached: patrols, containers, objectives, entries and ways out', () => {
  const L = buildDowntown(), pts: Parameters<typeof check>[2] = [];
  L.groups.forEach((q) => q.routes.forEach((r, i) => r.forEach((p) => pts.push({ name: `${q.squad} route ${i}`, p, reach: 0.5, up: 0.5 }))));
  for (const q of L.places!) { q.items.forEach((p, i) => pts.push({ name: `${q.id} item ${i}`, p, reach: 1.15, up: 1.4, see: true })); q.officer!.forEach((r) => r.forEach((p) => pts.push({ name: `${q.id} officer`, p, reach: 0.5, up: 0.5 }))); }
  for (const c of L.containers!) pts.push({ name: `${c.kind} ${c.id}`, p: c.pos, reach: 1.15, up: 1.7, see: true });
  for (const e of [...L.entries!, ...L.extractions!]) pts.push({ name: e.id, p: e.pos, reach: 0.6, up: 0.5 });
  const bad = L.entries!.flatMap((e, i) => check(L, e.pos, i ? pts.filter((q) => q.reach <= 0.6) : pts).map((b) => `${e.id}: ${b}`));
  assert.equal(bad.length, 0, `\n${bad.join('\n')}`);
  assert.ok(L.containers!.length >= 80, `${L.containers!.length} containers`);
});

test('every station in the hideout can be reached', () => {
  const L = buildHideout(), bad = check(L, L.spawn.pos, L.stations.map((s) => ({ name: s.id, p: s.pos, reach: 1.15, up: 1.7, see: true })));
  assert.equal(bad.length, 0, `\n${bad.join('\n')}`);
});
