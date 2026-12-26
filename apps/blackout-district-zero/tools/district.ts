/** Checks what is new in the district with real key and mouse events: flashlight, papers, switches, transmitter, alarm, archive. `node tools/district.ts [screenshot folder]`; the dev server must be running. */
import { strict as assert } from 'node:assert';
import { Browser, sleep } from './browser.ts';

const out = process.argv[2], b = await Browser.open('http://localhost:5190/');
let step = 'start', mx = 960, my = 540;
const done = (name: string, detail = ''): void => { console.log(`ok   ${name}${detail ? ` (${detail})` : ''}`); };
const get = <T>(code: string): Promise<T> => b.run<T>(`const a = bdz, g = a.sim, p = g.player; return ${code}`);
const shot = async (n: string): Promise<void> => { if (out) await b.shot(`${out}/d-${n}.jpg`); };
const click = async (text: string, sel = 'button'): Promise<void> => {
  await b.until(`[...document.querySelectorAll(${JSON.stringify(sel)})].some((x) => x.getClientRects().length && x.textContent.trim().startsWith(${JSON.stringify(text)}))`, 6);
  [mx, my] = await b.run<[number, number]>(`const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.getClientRects().length && x.textContent.trim().startsWith(${JSON.stringify(text)})); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]`);
  await b.mouse('mouseMoved', mx, my); await b.mouse('mousePressed', mx, my, 'left'); await b.mouse('mouseReleased', mx, my, 'left'); await sleep(200);
};
/** Turns towards a point with the mouse; returns how far off it still was. */
const steer = async (x: number, y: number | null, z: number): Promise<number> => {
  const [dy, dp, k] = await get<[number, number, number]>(`(() => { const e = p.eye(), dx = ${x} - e.x, dz = ${z} - e.z, w = Math.atan2(-dx, -dz) - p.yaw; return [Math.atan2(Math.sin(w), Math.cos(w)), ${y === null ? 0 : `Math.atan2(${y} - e.y, Math.hypot(dx, dz))`} - p.pitch, 0.0021 * a.settings.sensitivity]; })()`);
  const c = (v: number): number => Math.max(-300, Math.min(300, Math.round(v))); mx += c(-dy / k); my += c(-dp / k); await b.mouse('mouseMoved', mx, my); return Math.max(Math.abs(dy), y === null ? 0 : Math.abs(dp));
};
const face = async (x: number, y: number, z: number): Promise<void> => { for (let i = 0; i < 40; i++) { if ((await steer(x, y, z)) < 0.006) return; await sleep(30); } };
/** Stands the player on the floor beside a point, with a clear view of it, and looks at it. */
const beside = async (code: string): Promise<void> => {
  const t = await b.run<number[] | null>(`const g = bdz.sim, m = ${code}; if (!m) return null; const t = m.pos; for (let r = 0.8; r < 1.5; r += 0.15) for (let i = 0; i < 20; i++) { const q = g.nav.pos(g.nav.nearest({ x: t.x + Math.cos(i * 0.314) * r, y: t.y - 0.9, z: t.z + Math.sin(i * 0.314) * r })), d = Math.hypot(q.x - t.x, q.z - t.z); if (d < 1.6 && d > 0.45 && Math.abs(q.y - t.y) < 1.9 && g.world.clear({ x: q.x, y: q.y + 1.62, z: q.z }, { x: t.x + (q.x - t.x) * 0.12, y: t.y + 0.05, z: t.z + (q.z - t.z) * 0.12 }, 2)) { Object.assign(g.player.pos, { x: q.x, y: q.y, z: q.z }); return [t.x, t.y, t.z]; } } return [];`);
  assert.ok(t, `nothing like ${code}`); assert.ok(t.length, `no place to stand beside ${code}`); await sleep(150); await face(t[0], t[1], t[2]); await sleep(150);
};
const calm = (): Promise<void> => b.run('bdz.sim.enemies = []; bdz.sim.squads = []');
/** Starts a deployment whose plan fits, trying new boards until one does. */
const deploy = async (want: string, condition: string): Promise<void> => {
  await b.run(`const a = bdz; a.settings.openZones = true; const P = a.profile.constructor; for (let seed = 1; seed < 400; seed++) { const p = P.fresh(seed, a.district.places); p.forecast = '${condition}'; a.profile = p; a.syncBoard(); for (const c of a.profile.contracts) { p.accepted = c.id; if (!(${want})) continue; const e = a.district.entries.find((e) => e.zone === c.zone); await a.deploy(e.id); return; } } throw new Error('no such contract');`);
  await b.until('bdz.mode === "play" && bdz.place === "district"', 60); await sleep(500);
};

try {
  await b.until('window.bdz && bdz.mode === "title" && !document.querySelector(".loading:not(.gone)")', 60); await sleep(700); await b.run('localStorage.clear()'); await click('New game'); await b.until('bdz.mode === "play" && bdz.place === "hideout"', 30);
  step = 'flashlight'; await deploy('c.type === "signal" && c.zone === "industrial"', 'night'); await calm(); assert.equal(await get('g.condition.id'), 'night'); const dark = await get<boolean>('p.torch'); await b.tap('KeyL'); await sleep(200); assert.equal(await get('p.torch'), !dark); await shot('torch'); await b.tap('KeyL'); await sleep(200); assert.equal(await get('p.torch'), dark); done('L turns the flashlight on and off');

  step = 'transmitter'; const tx = 'g.machines.find((m) => m.look === "transmitter")'; await beside(tx); await shot('transmitter'); assert.ok((await get<number>('g.mission.signal()')) > 0.8, 'the receiver is strong beside it'); const label = await get<string>('g.target?.label ?? "nothing"'); await b.tap('KeyF'); await sleep(600); assert.ok(await get<boolean>('!!g.working'), `working after F on "${label}"`); await b.tap('KeyF'); await sleep(200); assert.equal(await get('!!g.working'), false, 'F stops it'); assert.equal(await get('g.mission.primaryDone()'), false);
  await b.tap('KeyF'); await b.until('bdz.sim.mission.primaryDone()', 20); await shot('recorded'); done('find the transmitter and record it, with a way to stop', label);

  step = 'paper'; await beside('g.machines.find((m) => m.look === "document")'); const paper = await get<string>('g.target?.label ?? "nothing"'); await b.tap('KeyF'); await b.until('bdz.mode === "screen"', 4); await sleep(200); await shot('paper'); const t0 = await get<number>('g.time'); await sleep(300); assert.ok((await get<number>('g.time')) > t0, 'the game keeps running'); await click('Put it away'); await b.until('bdz.mode === "play"', 4); assert.equal(await get('a.profile.docs.length'), 1); done('read a paper and keep it', paper);

  step = 'dying keeps papers'; await b.run('const p = bdz.sim.player; p.vest = 0; p.health = 1; p.hurt(60, "torso", 9999, 1, { x: 0, y: 0, z: 1 }, 12)'); await b.until('bdz.menus.screen === "death"', 8); await sleep(200); await click('See what is left'); await b.until('bdz.mode === "screen" && bdz.place === "hideout"', 10); await sleep(300); await click('Back to the hideout'); await b.until('bdz.mode === "play"', 5); await b.run('bdz.openScreen("missions")'); await sleep(200); await click('Intelligence Room, 1 of 20 papers'); await sleep(200); await shot('archive'); assert.ok(await b.run<boolean>(`return document.querySelector('.screen').textContent.includes(${JSON.stringify(paper.replace(/^Read /, ''))})`)); done('papers survive death and are in the archive');

  step = 'switch'; let found = false; for (let i = 0; i < 12 && !found; i++) { await deploy(`Math.random() < 0.3`, 'overcast'); found = await get<boolean>('g.mission.exits.some((e) => e.needs?.kind === "power")'); if (!found) { await b.run('bdz.profile.running = null'); } } assert.ok(found, 'a way out that needs power'); await calm();
  const exit = 'g.mission.exits.find((e) => e.needs?.kind === "power")'; assert.equal(await get(`g.mission.isOpen(${exit})`), false); await beside(`(() => { const q = ${exit.replaceAll('g.', 'bdz.sim.')}.needs.at; return bdz.sim.machines.find((m) => Math.hypot(m.pos.x - q.x, m.pos.z - q.z) < 0.6); })()`); const lever = await get<string>('g.target?.label ?? "nothing"'); await shot('lever'); await b.tap('KeyF'); await b.until(`(() => { const g = bdz.sim; return g.mission.isOpen(${exit}); })()`, 15); await sleep(200); await shot('power'); done('restore power to open a way out', lever);

  step = 'alarm'; await deploy('c.zone === "industrial"', 'overcast'); const n = await get<number>('g.enemies.length');
  await b.run('const g = bdz.sim; const keep = () => { g.player.health = 100; g.player.bleeding = false; if (bdz.sim === g) requestAnimationFrame(keep); }; keep(); g.response.raise(g.squads.find((s) => s.zone === "industrial"), g.player.pos, "panel", g.level.alarms.find((x) => x.zone === "industrial" || !x.zone).pos)');
  await sleep(400); await shot('alarm'); await b.until(`bdz.sim.enemies.length > ${n}`, 60); done('an alarm brings reinforcements', `${n} to ${await get<number>('g.enemies.length')} hostiles`);
  step = 'cut the alarm'; await calm(); await beside('g.machines.find((m) => m.look === "panel" && m.lamp === "green")'); assert.equal(await get('g.target?.label'), 'Cut the alarm'); await b.tap('KeyF'); await sleep(2200); assert.notEqual(await get('g.target?.label ?? null'), 'Cut the alarm'); await shot('cut'); done('cut an alarm panel so it cannot be used');
  const bad = [...new Set(b.problems)].filter((p) => !p.includes('X4122') && !p.includes('beforeunload')); assert.equal(bad.length, 0, bad.join('\n')); done('no errors in the console');
} catch (e) { console.log(`FAIL at ${step}: ${(e as Error).message}`); await shot('failure'); process.exitCode = 1; if (b.problems.length) console.log([...new Set(b.problems)].join('\n').slice(0, 1200)); } finally { await b.close(); }
