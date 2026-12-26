/** Milestone 2 features with real key and mouse events. `node tools/features.ts [screenshot folder]`; the dev server must be running. */
import { strict as assert } from 'node:assert';
import { Browser, sleep } from './browser.ts';

const out = process.argv[2], b = await Browser.open('http://localhost:5190/');
let mx = 960, my = 540, failed = 0;
const get = <T>(code: string): Promise<T> => b.run<T>(`const g = bdz.sim, p = g.player, h = p.hands; return ${code}`);
const shot = async (n: string): Promise<void> => { if (out) await b.shot(`${out}/${n}.jpg`); };
const press = (button: 'left' | 'right', down: boolean): Promise<void> => b.mouse(down ? 'mousePressed' : 'mouseReleased', mx, my, button);
const put = (x: number, y: number, z: number, yaw: number, pitch = 0): Promise<void> => b.run(`Object.assign(bdz.sim.player.pos, { x: ${x}, y: ${y}, z: ${z} }); bdz.sim.player.yaw = ${yaw}; bdz.sim.player.pitch = ${pitch};`);
const fresh = (weapons: string[]): Promise<void> => b.run(`bdz.start(${JSON.stringify(weapons)}); bdz.sim.enemies = []; bdz.sim.squads = [];`);
/** Each check stands alone, so one failure does not hide the rest. */
const check = async (name: string, f: () => Promise<string | void>): Promise<void> => { try { const d = await f(); console.log(`ok   ${name}${d ? ` (${d})` : ''}`); } catch (e) { failed++; console.log(`FAIL ${name}: ${(e as Error).message.replace(/\s+/g, ' ').slice(0, 260)}`); await shot(`fail-${name.slice(0, 12)}`); } };

try {
  await b.until('window.bdz && document.querySelector(".menu h1") && !document.querySelector(".loading:not(.gone)")'); await sleep(500);
  const q = await b.run<number[]>(`const r = [...document.querySelectorAll('button')].find((x) => x.textContent === 'Training yard').getBoundingClientRect(); return [r.x + 20, r.y + 12]`);
  [mx, my] = q.map(Math.round); await b.mouse('mouseMoved', mx, my); await press('left', true); await press('left', false);
  await b.until('bdz.mode === "play" && document.pointerLockElement', 5); await fresh(['ar6', 'brack12']); await sleep(900);

  await check('vault over the firing counter', async () => {
    await put(-34, 0.05, 18.4, 0); await sleep(150); await b.key('KeyW', true); await sleep(180); await b.tap('Space', 50); await sleep(170); await shot('vault'); const mid = await get<boolean>('p.vault !== null'); await sleep(650); await b.key('KeyW', false);
    const z = await get<number>('p.pos.z'); assert.ok(z < 17, `still at z ${z}`); assert.ok(mid, 'no vault in progress'); await sleep(300);
  });
  await check('lean both ways moves the eye and rolls the view', async () => {
    await put(-13.2, 0, -8.6, 1.57); await sleep(250); const a = await get<number>('p.eye().z');
    await b.key('KeyQ', true); await sleep(450); const l = await get<number>('p.eye().z'); await shot('lean'); await b.key('KeyQ', false); await b.key('KeyE', true); await sleep(600); const r = await get<number>('p.eye().z'); await b.key('KeyE', false); await sleep(300);
    assert.ok(l - a > 0.25 && a - r > 0.25, `${l - a} / ${a - r}`); return `${(l - a).toFixed(2)} m and ${(a - r).toFixed(2)} m`;
  });
  await check('bleeding costs health until a bandage is on', async () => {
    await b.run('const p = bdz.sim.player; p.health = 60; p.bleeding = true; bdz.sim.emit({ type: "bleed", started: true });'); await sleep(900); assert.ok((await get<number>('p.health')) < 59.6); await shot('bleed');
    await b.tap('Digit4'); await sleep(1100); assert.equal(await get('h.state'), 'use'); await shot('bandage'); await sleep(1900); assert.equal(await get('p.bleeding'), false); assert.equal(await get('h.supplies.bandage'), 2);
  });
  await check('medkit restores health', async () => { const a = await get<number>('p.health'); await b.tap('Digit5'); await sleep(2300); await shot('medkit'); await sleep(2700); const c = await get<number>('p.health'); assert.ok(c > a + 30, `${a} to ${c}`); return `${a.toFixed(0)} to ${c.toFixed(0)}`; });
  await check('doors open, and close again', async () => {
    const d = await get<number[]>(`(() => { const d = g.doors[0].box; return [d.x, d.y, d.z]; })()`); await put(d[0] - 1.3, 0.05, d[2], -1.5708, -0.1); await sleep(250); assert.equal(await get('g.target?.label'), 'Open door'); await b.tap('KeyF'); await sleep(900); await shot('door'); assert.equal(await get('g.doors[0].open'), true);
    // The open leaf has swung aside, so look at it where it now stands.
    await b.run('const p = bdz.sim.player, d = bdz.sim.doors[0].box, e = p.eye(); p.yaw = Math.atan2(-(d.x - e.x), -(d.z - e.z));'); await sleep(200); assert.equal(await get('g.target?.label'), 'Close door'); await b.tap('KeyF'); await sleep(900); assert.equal(await get('g.doors[0].open'), false);
  });
  await check('glass breaks and stays broken', async () => {
    const w = await get<number[]>(`(() => { const s = g.panes.find((x) => x.box.z > -10.6 && x.box.y < 3).box; return [s.x, s.y, s.z]; })()`); await put(w[0], 0.12, w[2] + 2.4, 0, Math.atan2(w[1] - 1.78, 2.4)); await sleep(300); await shot('glass-before');
    const n = await get<number>('g.panes.filter((x) => x.broken).length'); await press('left', true); await sleep(70); await press('left', false); await sleep(130); await shot('glass-after'); assert.ok((await get<number>('g.panes.filter((x) => x.broken).length')) > n);
  });
  await check('inspect, and the shotgun loads shell by shell until fired', async () => {
    await b.tap('KeyV'); await sleep(800); await shot('inspect'); await sleep(1700); await b.tap('Digit2'); await sleep(1300); await b.run('bdz.sim.player.hands.weapon.tube = 1;'); await b.tap('KeyR'); await sleep(1500); await shot('shells'); const mid = await get<number>('h.weapon.tube'), before = await get<number>('g.shotsFired'); await press('left', true); await sleep(90); await press('left', false); await sleep(800); const after = await get<number>('h.weapon.tube');
    assert.ok(mid >= 2, `tube ${mid}`); assert.ok(after < 6, `tube ${after}`); assert.equal((await get<number>('g.shotsFired')) - before, 1, 'shots after one click'); return `${mid} loaded before firing`;
  });
  await check('near misses suppress the player', async () => { await b.run('for (let i = 0; i < 4; i++) bdz.sim.player.suppress(0.3);'); await sleep(60); await shot('suppressed'); const s = await get<number>('p.suppression'); assert.ok(s > 0.5); await sleep(2600); assert.ok((await get<number>('p.suppression')) < 0.05); });
  await check('each weapon fires, reloads and shows its own handling', async () => {
    const rows: string[] = [];
    for (const [id, key] of [['ar6', 'Digit1'], ['vesk9', 'Digit1'], ['brack12', 'Digit1'], ['tarnp9', 'Digit3']] as const) {
      await fresh([id]); await sleep(150); if (id === 'tarnp9') await b.tap(key); await sleep(1200); await put(-34, 0.05, 6, 0, 0); assert.equal(await get('h.weapon.def.id'), id);
      const a = await get<number>('g.shotsFired'); await press('right', true); await sleep(600); const y = await get<number>('p.pitch'); await press('left', true); await sleep(1000); await shot(`fire-${id}`); const climb = await get<number>('Math.max(p.pitch, p.eyePitch ?? p.pitch)'); await press('left', false); await press('right', false); await sleep(300);
      const n = (await get<number>('g.shotsFired')) - a; assert.ok(n >= 1, `${id} fired ${n}`); const t = await get<number>('g.time'); await b.tap('KeyR'); await b.until('bdz.sim.player.hands.state === "ready" && bdz.sim.player.hands.weapon.chambered', 8); rows.push(`${id}: ${n} fired while held, reload ${((await get<number>('g.time')) - t).toFixed(1)} s, climb ${((climb - y) * 57.3).toFixed(1)}°`);
    }
    return rows.join('; ');
  });
  const bad = [...new Set(b.problems)].filter((p) => !p.includes('X4122')); await check('no errors in the console', async () => { assert.equal(bad.length, 0, bad.join('\n')); });
} catch (e) { failed++; console.log(`FAIL setup: ${(e as Error).message}`); } finally { await b.close(); }
if (failed) process.exitCode = 1;
