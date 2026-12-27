import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { V3 } from '../src/core/math.ts';
import { buildDistrict } from '../src/levels/district.ts';
import { buildHideout } from '../src/levels/hideout.ts';
import type { LevelDef } from '../src/levels/types.ts';
import { SIGHT } from '../src/sim/collision.ts';
import { GameSim } from '../src/sim/game.ts';

interface Point { name: string; p: V3; reach: number; up: number; see?: boolean }
/** Collects every problem so one run shows them all. The grid only keeps ground that connects to the start. */
function check(level: LevelDef, points: Point[]): string[] {
  const g = new GameSim(level, { seed: 1, enemies: false }), bad: string[] = [];
  for (const { name, p, reach, up, see } of points) {
    // A place to stand within reach (and from which the thing can be seen).
    let ok = false, near = 9;
    for (let a = 0; a < 16 && !ok; a++) for (const d of [0, 0.4, 0.8, 1.15]) {
      if (d > reach) continue;
      for (const y of [0, -0.8, -1.3]) {
        const n = g.nav.nearest({ x: p.x + Math.cos(a * 0.3927) * d, y: p.y + y, z: p.z + Math.sin(a * 0.3927) * d }); if (n < 0) continue;
        const q = g.nav.pos(n), flat = Math.hypot(q.x - p.x, q.z - p.z), dy = p.y - q.y;
        near = Math.min(near, flat);
        if (flat > reach + 0.4 || dy < -0.5 || dy > up || (see && !g.world.clear({ x: q.x, y: q.y + 1.6, z: q.z }, p, SIGHT))) continue;
        ok = true; break;
      }
      if (ok) break;
    }
    if (!ok) bad.push(`${name} at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)} (nearest floor ${near.toFixed(2)} m)`);
  }
  return bad;
}

test('everything in the district can be reached: patrols, containers, objectives, documents, ways in and out', () => {
  const L = buildDistrict(), pts: Point[] = [], stand = (name: string, p: V3): void => { pts.push({ name, p, reach: 0.5, up: 0.5 }); }, hand = (name: string, p: V3, up = 1.6): void => { pts.push({ name, p, reach: 1.15, up, see: true }); };
  for (const q of L.groups) q.routes.forEach((r, i) => r.forEach((p, k) => stand(`${q.zone} ${q.squad} route ${i}.${k}`, p)));
  for (const q of L.places!) {
    assert.ok(q.items.length >= 3 && q.officer && q.signals?.length, `${q.id} suits every kind of contract`);
    q.items.forEach((p, i) => hand(`${q.id} item ${i}`, p, 1.4)); q.officer.forEach((r, i) => r.forEach((p, k) => stand(`${q.id} officer ${i}.${k}`, p)));
    q.signals.forEach((s) => hand(`${q.id} signal`, { x: s.pos.x - Math.sin(s.yaw) * 0.45, y: s.pos.y + 0.8, z: s.pos.z - Math.cos(s.yaw) * 0.45 }));
  }
  for (const c of L.containers!) hand(`${c.kind} ${c.id}`, c.pos, 1.7);
  for (const d of L.docs!) hand(`document ${d.doc}`, { ...d.pos, y: d.pos.y + 0.02 });
  for (const a of L.alarms!) hand(`alarm ${a.id}`, a.pos);
  for (const e of [...L.entries!, ...L.extractions!, ...L.reinforcements!]) stand(`${e.zone} ${e.id}`, e.pos);
  for (const e of L.extractions!) if (e.needs) hand(`${e.id} condition`, e.needs.at);
  for (const l of L.lifts!) for (const k of l.buttons) if (k.on !== 'ride') hand(`lift button ${k.on}`, k.pos);
  const bad = check(L, pts);
  assert.equal(bad.length, 0, `${bad.length} of ${pts.length}\n${bad.join('\n')}`);
  for (const z of ['forest', 'downtown', 'industrial', 'underground'] as const) {
    const of = <T extends { zone?: string }>(l: T[]): T[] => l.filter((q) => q.zone === z);
    assert.ok(of(L.extractions!).filter((e) => !e.needs).length >= 2, `${z} has two ways out without conditions`); assert.ok(of(L.extractions!).some((e) => e.needs), `${z} has a conditional way out`);
    assert.ok(of(L.entries!).length && of(L.places!).length >= 4 && of(L.docs!).length === 5 && of(L.reinforcements!).length >= 3, `${z} is complete`);
  }
  const ids = [...L.containers!, ...L.doors, ...L.panes].map((q) => q.id); assert.equal(new Set(ids).size, ids.length, 'ids are unique');
});

test('every station in the hideout can be reached', () => {
  const L = buildHideout(), bad = check(L, L.stations.map((s) => ({ name: s.id, p: s.pos, reach: 1.15, up: 1.7, see: true })));
  assert.equal(bad.length, 0, `\n${bad.join('\n')}`);
});
