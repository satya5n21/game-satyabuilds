import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { WEAPONS } from '../src/data/weapons.ts';
import { reloadKeys, warp } from '../src/render/rig.ts';

const file = JSON.parse(readFileSync(new URL('../public/assets/hands.json', import.meta.url), 'utf8')) as { bones: { name: string; parent: number }[]; clips: { name: string; dur: number }[] };
const dur = (n: string): number => file.clips.find((c) => c.name === n)!.dur;

test('the modelled reload reaches each moment exactly when the rules do', () => {
  const r = WEAPONS.vesk9.reload; assert.equal(r.type, 'magazine'); if (r.type !== 'magazine') return;
  for (const [s, clip] of [[r.tactical, 'reload'], [r.empty, 'reloadEmpty']] as const) {
    const k = reloadKeys(s); assert.equal(warp(k, 0), 0); assert.ok(Math.abs(warp(k, s.magOut) - 0.7) < 1e-6); assert.ok(Math.abs(warp(k, s.magIn) - 2.68) < 1e-6); if (s.bolt) assert.ok(Math.abs(warp(k, s.bolt) - 3.55) < 1e-6);
    let last = 0; for (let t = 0; t <= s.dur + 0.1; t += 0.01) { const c = warp(k, t); assert.ok(c >= last && c <= dur(clip), `${clip} at ${t}: ${c}`); last = c; }
  }
});

test('the hands file has every movement and bone the game asks for', () => {
  for (const n of ['idle', 'draw', 'inspect', 'reload', 'reloadEmpty', 'run', 'shot']) assert.ok(dur(n) > 0, n);
  for (const n of ['PBody', 'Pmag', 'Rif']) assert.ok(file.bones.some((b) => b.name === n), n);
  file.bones.forEach((b, i) => assert.ok(b.parent < i));
});
