/**
 * Milestone 4 acceptance with real key and mouse events: one walk from the forest through Downtown, the Industrial Zone, down the lift,
 * through the Underground Facility and up the metro stairs, with frame times for each zone. The player cannot die, everything else is as in play.
 * `node tools/crossing.ts [screenshot folder] [condition] [quality]`; the dev server must be running.
 */
import { strict as assert } from 'node:assert';
import { Browser, sleep } from './browser.ts';

const [out, condition = 'dusk', quality = 'medium'] = process.argv.slice(2), b = await Browser.open('http://localhost:5188/');
let step = 'start', mx = 960, my = 540, held = false;
const done = (name: string, detail = ''): void => { console.log(`ok   ${name}${detail ? ` (${detail})` : ''}`); };
const get = <T>(code: string): Promise<T> => b.run<T>(`const a = bdz, g = a.sim, p = g.player; return ${code}`);
const shot = async (n: string): Promise<void> => { if (out) await b.shot(`${out}/x-${n}.jpg`); };
const click = async (text: string, sel = 'button'): Promise<void> => {
  await b.until(`[...document.querySelectorAll(${JSON.stringify(sel)})].some((x) => x.getClientRects().length && x.textContent.trim().startsWith(${JSON.stringify(text)}))`, 6);
  [mx, my] = await b.run<[number, number]>(`const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.getClientRects().length && x.textContent.trim().startsWith(${JSON.stringify(text)})); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]`);
  await b.mouse('mouseMoved', mx, my); await b.mouse('mousePressed', mx, my, 'left'); await b.mouse('mouseReleased', mx, my, 'left'); await sleep(200);
};
const go = async (on: boolean): Promise<void> => { if (on !== held) { held = on; await b.key('KeyW', on); } };
/** Turns towards a point with the mouse; returns how far off it still was. */
const steer = async (x: number, y: number | null, z: number): Promise<number> => {
  const [dy, dp, k] = await get<[number, number, number]>(`(() => { const e = p.eye(), dx = ${x} - e.x, dz = ${z} - e.z, w = Math.atan2(-dx, -dz) - p.yaw; return [Math.atan2(Math.sin(w), Math.cos(w)), ${y === null ? 0 : `Math.atan2(${y} - e.y, Math.hypot(dx, dz))`} - p.pitch, 0.0021 * a.settings.sensitivity]; })()`);
  const c = (v: number): number => Math.max(-300, Math.min(300, Math.round(v))); mx += c(-dy / k); my += c(-dp / k); await b.mouse('mouseMoved', mx, my); return Math.max(Math.abs(dy), y === null ? 0 : Math.abs(dp));
};
const face = async (x: number, y: number, z: number): Promise<void> => { for (let i = 0; i < 40; i++) { if ((await steer(x, y, z)) < 0.01) return; await sleep(30); } };
const walkTo = async (x: number, y: number, z: number, direct = false): Promise<void> => {
  for (let tries = 0; tries < 6; tries++) {
    const path = direct ? [[x, y, z]] : await get<number[][] | null>(`g.nav.path(p.pos, g.nav.pos(g.nav.nearest({ x: ${x}, y: ${y}, z: ${z} })))?.map((n) => [n.x, n.y, n.z])`); assert.ok(path, `no path to ${x}, ${z}`);
    let stuck = false;
    for (const [i, [sx, sy, sz]] of path.entries()) {
      let best = 1e9, since = Date.now(); const near = i === path.length - 1 ? 0.5 : 0.4;
      for (;;) {
        const d = await get<number>(`Math.hypot(p.pos.x - ${sx}, p.pos.z - ${sz}) + (Math.abs(p.pos.y - ${sy}) > 1.5 ? 2 : 0)`); if (d < near) break;
        if (d < best - 0.15) { best = d; since = Date.now(); } if (Date.now() - since > 2500) { stuck = true; break; }
        const off = await steer(sx, null, sz); await go(off < 0.5); await sleep(16);
      }
      if (stuck) break;
    }
    await go(false); if (!stuck) return; snags.push(await get<string>('[p.pos.x, p.pos.y, p.pos.z].map((v) => v.toFixed(1)).join(" ")')); await b.key('KeyS', true); await sleep(250); await b.key('KeyS', false);
  }
  throw new Error(`could not walk to ${x}, ${y}, ${z}; got stuck at ${snags.join(' / ')}`);
};
const snags: string[] = [];
const leg = async (name: string, zone: string, f: () => Promise<void>): Promise<void> => {
  step = name; const n = await get<number>('a.stats.frames.length'), t = Date.now(); await f(); const s = await b.run<{ n: number; avg: number; p99: number; max: number; slow: number; bad: number; script: number }>(`const F = bdz.stats.frames.slice(${n}), q = [...F].sort((x, y) => x - y), s = bdz.stats.script.slice(${n}).sort((x, y) => x - y); return { n: F.length, avg: 1000 * F.length / F.reduce((a, c) => a + c, 0), p99: q[Math.floor(q.length * 0.99)], max: q.at(-1), slow: F.filter((x) => x > 20).length, bad: F.filter((x) => x > 50).length, script: s[Math.floor(s.length * 0.99)] }`);
  const here = await b.run<string>('return document.querySelector(".loading:not(.gone)") ? "a loading screen" : bdz.mode'); assert.equal(here, 'play'); assert.equal(await get('a.zoneNow?.() ?? null') ?? zone, zone);
  done(name, `${((Date.now() - t) / 1000).toFixed(0)} s, ${s.avg.toFixed(1)} fps, 99% under ${s.p99.toFixed(1)} ms, worst ${s.max.toFixed(0)} ms, ${s.slow} of ${s.n} over 20 ms, ${s.bad} over 50 ms, script 99% ${s.script.toFixed(1)} ms`); await shot(zone + '-' + name.split(' ')[0]);
};

try {
  await b.until('window.bdz && bdz.mode === "title" && !document.querySelector(".loading:not(.gone)")', 60); await sleep(700); await b.run('localStorage.clear()');
  step = 'test option'; await click('Settings'); await click('Test'); await b.run(`[...document.querySelectorAll('label, .row, .field')].find((x) => x.textContent.includes('Open every zone')).querySelector('input, button').setAttribute('data-t', '1')`);
  const r = await b.run<[number, number]>(`const r = document.querySelector('[data-t]').getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]`); [mx, my] = r; await b.mouse('mouseMoved', mx, my); await b.mouse('mousePressed', mx, my, 'left'); await b.mouse('mouseReleased', mx, my, 'left'); await sleep(200);
  assert.equal(await b.run('return bdz.settings.openZones'), true); done('the test option opens every zone'); await click('Back');
  step = 'deploy'; await click('New game'); await b.until('bdz.mode === "play" && bdz.place === "hideout"', 30); await b.run(`const a = bdz; a.settings.quality = '${quality}'; a.settings.autoScale = false; a.apply(); const c = a.profile.contracts.find((x) => x.zone === 'forest'); a.profile.accepted = c.id; a.profile.forecast = '${condition}'; a.openScreen('deploy')`);
  await click('River checkpoint'); await click('Deploy', 'button.primary'); await b.until('bdz.mode === "play" && bdz.place === "district" && document.pointerLockElement', 60);
  await b.run('const heal = () => { const p = bdz.sim.player; p.health = 100; p.bleeding = false; requestAnimationFrame(heal); }; heal()'); await sleep(1200); done('deploy at the river checkpoint', `${await get<number>('g.enemies.length')} hostiles, ${await get<string>('g.condition.id')}`);
  await b.key('ShiftLeft', true);
  await leg('forest to the Downtown gap', 'forest', () => walkTo(-57.5, 0, 0));
  await leg('Harrow Street to the works gate', 'downtown', () => walkTo(54, 0, 0));
  await leg('container yard to the lift house', 'industrial', () => walkTo(98, 0, 5.6));
  await leg('lift down', 'lift', async () => {
    await walkTo(98, 0.06, 2, true); const q = await get<number[]>('(() => { const m = g.machines.find((m) => m.look === "none" && m.label() === "Go down").pos; return [m.x, m.y, m.z]; })()');
    await face(q[0], q[1], q[2]); await sleep(150); assert.equal(await get('g.target?.label'), 'Go down'); await b.tap('KeyF'); await b.until('bdz.sim.player.pos.y < -7 && bdz.sim.lifts[0].gates.low === 1', 20);
  });
  await leg('facility to the metro stairs', 'underground', async () => { await walkTo(98, -7.14, 5.8, true); await walkTo(48, 0.12, 9.4); });
  await leg('metro back into Downtown', 'downtown', () => walkTo(30, 0, 2));
  if (snags.length) console.log(`snagged at ${snags.join(' / ')}`);
  console.log(JSON.stringify(await b.run('return { size: bdz.info.w + "x" + bdz.info.h, quality: bdz.settings.quality, programs: bdz.info.programs, textures: bdz.info.textures, heapMB: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1e6), kills: bdz.sim.kills }')));
  const bad = [...new Set(b.problems)].filter((p) => !p.includes('X4122') && !p.includes('beforeunload')); assert.equal(bad.length, 0, bad.join('\n')); done('no errors in the console');
} catch (e) { console.log(`FAIL at ${step}: ${(e as Error).message}`); await shot('failure'); process.exitCode = 1; if (b.problems.length) console.log([...new Set(b.problems)].join('\n').slice(0, 1200)); } finally { await b.close(); }
