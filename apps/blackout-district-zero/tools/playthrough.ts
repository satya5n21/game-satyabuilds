/** Milestone 1 acceptance with real key and mouse events. `node tools/playthrough.ts [screenshot folder]`; the dev server must be running. */
import { strict as assert } from 'node:assert';
import { Browser, sleep } from './browser.ts';

const out = process.argv[2], b = await Browser.open('http://localhost:5190/');
let step = 'start', mx = 960, my = 540;
const done = (name: string, detail = ''): void => { console.log(`ok   ${name}${detail ? ` (${detail})` : ''}`); };
const get = <T>(code: string): Promise<T> => b.run<T>(`const g = bdz.sim, p = g.player, h = p.hands; return ${code}`);
const shot = async (n: string): Promise<void> => { if (out) await b.shot(`${out}/${n}.jpg`); };
const click = async (text: string): Promise<void> => { const r = await b.run<[number, number] | null>(`const e = [...document.querySelectorAll('button')].find((x) => x.textContent === ${JSON.stringify(text)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const q = e.getBoundingClientRect(); return [q.x + q.width / 2, q.y + q.height / 2];`); assert.ok(r, `no button "${text}"`); [mx, my] = r.map(Math.round); await b.mouse('mouseMoved', r[0], r[1]); await b.mouse('mousePressed', r[0], r[1], 'left'); await b.mouse('mouseReleased', r[0], r[1], 'left'); await sleep(120); };
/** Turns with the mouse until the crosshair is on a point. */
const face = async (x: number, y: number, z: number): Promise<void> => {
  for (let i = 0; i < 40; i++) {
    const [dy, dp, k] = await get<[number, number, number]>(`(() => { const e = p.eye(), dx = ${x} - e.x, dY = ${y} - e.y, dz = ${z} - e.z, a = Math.atan2(-dx, -dz) - p.yaw; return [Math.atan2(Math.sin(a), Math.cos(a)), Math.atan2(dY, Math.hypot(dx, dz)) - p.pitch, 0.0021 * bdz.settings.sensitivity * (1 + (1 / (h.weapon?.def.handling.adsZoom ?? 1) - 1) * h.ads)]; })()`);
    if (Math.abs(dy) < 0.004 && Math.abs(dp) < 0.004) return;
    const c = (v: number): number => Math.max(-300, Math.min(300, Math.round(v))); mx += c(-dy / k); my += c(-dp / k);
    await b.mouse('mouseMoved', mx, my); await sleep(45);
  }
};
const walkTo = async (x: number, z: number, near: number): Promise<void> => { await face(x, 1.5, z); await b.key('KeyW', true); for (let i = 0; i < 200; i++) { await sleep(30); if (await get<boolean>(`Math.hypot(p.pos.x - ${x}, p.pos.z - ${z}) < ${near}`)) break; } await b.key('KeyW', false); await sleep(150); };
const moved = async (keys: string[], ms: number): Promise<{ forward: number; right: number; speed: number }> => { const a = await get<number[]>('[p.pos.x, p.pos.z, p.yaw]'); for (const k of keys) await b.key(k, true); await sleep(ms); const speed = await get<number>('p.speed'); for (const k of keys) await b.key(k, false); await sleep(260); const c = await get<number[]>('[p.pos.x, p.pos.z]'), dx = c[0] - a[0], dz = c[1] - a[1]; return { forward: -dx * Math.sin(a[2]) - dz * Math.cos(a[2]), right: dx * Math.cos(a[2]) - dz * Math.sin(a[2]), speed }; };

try {
  step = 'title'; await b.until('document.querySelector(".menu h1") && !document.querySelector(".loading:not(.gone)")'); await sleep(900); await shot('1-title');
  await click('Training yard'); await b.until('bdz.mode === "play" && document.pointerLockElement', 5); done('title starts the game and captures the mouse');

  step = 'movement'; await b.run('bdz.sim.player.yaw = 0; bdz.sim.player.pitch = 0;'); await sleep(200);
  const at = await get<number[]>('[p.pos.x, p.pos.z]');
  const f = await moved(['KeyW'], 500); assert.ok(f.forward > 0.8 && Math.abs(f.right) < 0.1, JSON.stringify(f));
  const back = await moved(['KeyS'], 400); assert.ok(back.forward < -0.5); const l = await moved(['KeyA'], 350); assert.ok(l.right < -0.5); const r = await moved(['KeyD'], 350); assert.ok(r.right > 0.5);
  const run = await moved(['KeyW'], 600), sprint = await moved(['ShiftLeft', 'KeyW'], 600); assert.ok(sprint.speed > run.speed + 1, `${sprint.speed} vs ${run.speed}`);
  const stand = await get<number>('p.eye().y'); await b.tap('KeyC'); await sleep(400); const low = await get<number>('p.eye().y'); await b.tap('KeyC'); await sleep(400); assert.ok(stand - low > 0.4);
  await b.key('Space', true); await sleep(150); const up = await get<number>('p.pos.y'); await b.key('Space', false); await sleep(700); assert.ok(up > 0.3, `jumped ${up}`);
  await b.key('KeyE', true); await sleep(350); const lean = await get<number>('p.lean'); await b.key('KeyE', false); assert.ok(lean > 0.2, `lean ${lean}`);
  const yaw = await get<number>('p.yaw'); mx += 100; await b.mouse('mouseMoved', mx, my); await sleep(100); assert.ok(Math.abs((await get<number>('p.yaw')) - (yaw - 0.21)) < 0.03); done('move, sprint, crouch, jump, lean and look', `run ${run.speed.toFixed(1)}, sprint ${sprint.speed.toFixed(1)} m/s, start ${at.map((v) => v.toFixed(1))}`);

  step = 'weapons';
  for (const id of ['ar6', 'brack12']) {
    const w = await get<number[]>(`(() => { const q = g.pickups.find((x) => x.item.id === '${id}').pos; return [q.x, q.y, q.z]; })()`);
    await walkTo(w[0], w[2] - 0.9, 0.5); await face(w[0], w[1], w[2]); await sleep(150); if (id === 'ar6') await shot('2-pickup');
    assert.equal(await get<string>('g.target?.kind ?? "none"'), 'weapon'); await b.tap('KeyF'); await sleep(900);
  }
  assert.deepEqual(await get('h.slots.map((s) => s?.def.id)'), ['ar6', 'brack12', 'tarnp9']);
  for (const [k, id] of [['Digit1', 'ar6'], ['Digit2', 'brack12'], ['Digit3', 'tarnp9'], ['Digit1', 'ar6']]) { await b.tap(k); await sleep(1300); assert.equal(await get('h.weapon.def.id'), id); } done('pick up two weapons and switch between them');

  step = 'shooting'; const before = await get<number>('h.weapon.mag.rounds');
  await b.mouse('mousePressed', mx, my, 'right'); await sleep(450); assert.ok(await get<boolean>('h.ads > 0.95')); await b.mouse('mouseReleased', mx, my, 'right'); await sleep(350);
  await b.mouse('mousePressed', mx, my, 'left'); await sleep(420); await b.mouse('mouseReleased', mx, my, 'left'); const fired = before - (await get<number>('h.weapon.mag.rounds')); assert.ok(fired >= 4 && fired <= 7, `${fired} rounds`);
  await b.tap('KeyR'); await sleep(900); await shot('3-reload'); await sleep(1500); assert.equal(await get('h.weapon.mag.rounds + (h.weapon.chambered ? 1 : 0)'), 31);
  await b.tap('KeyT'); await sleep(1000); assert.match(await b.run<string>('return document.querySelector(".notices").textContent'), /Full/); await sleep(700);
  await b.tap('KeyB'); await sleep(150); assert.equal(await get('h.weapon.mode'), 1); await b.tap('KeyB'); await sleep(150); done('aim, fire, reload, check and fire mode', `${fired} rounds in 0.42 s`);

  step = 'enemies'; const board = await get<number[]>(`(() => { const s = g.level.stations.find((x) => x.kind === 'board').pos; return [s.x, s.y, s.z]; })()`);
  await walkTo(board[0], board[2] - 1.2, 0.6); await face(board[0], board[1], board[2]); await sleep(150); assert.equal(await get('g.target?.label'), 'Start the exercise'); await b.tap('KeyF'); await sleep(200); assert.equal(await get('g.enemies.length'), 8);
  // Skip the walk: stand behind the nearest patrol, then use the mouse as a player would.
  for (let kills = 0; kills < 2; kills++) {
    await b.run(`const g = bdz.sim, e = g.enemies.find((x) => !x.dead && x.pos.y < 0.5), s = Math.sin(e.yaw), c = Math.cos(e.yaw); let best = null; for (let d = 6; d > 1.5 && !best; d -= 0.5) { const q = { x: e.pos.x + s * d, y: e.pos.y, z: e.pos.z + c * d }; if (g.world.fits(q.x, q.z, 0.35, q.y + 0.5, q.y + 1.8) && g.world.clear({ ...q, y: q.y + 1.6 }, { ...e.pos, y: e.pos.y + 1.3 }, 2)) best = q; } Object.assign(g.player.pos, best ?? { x: e.pos.x, z: e.pos.z + 2 }); g.player.health = 100; window.mark = e;`);
    for (let i = 0; i < 12 && !(await b.run<boolean>('return mark.dead')); i++) { const q = await b.run<number[]>('return [mark.pos.x, mark.pos.y + (mark.crouch > 0.5 ? 0.85 : 1.3), mark.pos.z]'); await face(q[0], q[1], q[2]); await b.mouse('mousePressed', mx, my, 'left'); await sleep(200); await b.mouse('mouseReleased', mx, my, 'left'); }
    if (!kills) await shot('4-kill');
  }
  assert.ok((await get<number>('g.kills')) >= 1); done('defeat enemies', `${await get<number>('g.kills')} down, ${await get<number>('g.shotsHit')} of ${await get<number>('g.shotsFired')} shots hit`);

  step = 'pause'; await b.run('bdz.sim.player.health = 100'); await b.run('document.exitPointerLock()'); await b.until('bdz.mode === "pause"', 3); const t = await get<number>('g.time'); await sleep(400); assert.equal(await get('g.time'), t); await shot('5-pause');
  await click('Settings'); for (const tab of ['Controls', 'Keys', 'View', 'Graphics', 'Sound']) { await click(tab); await shot(`6-${tab.toLowerCase()}`); }
  await click('Keys'); await click('F'); await sleep(80); await b.tap('KeyG'); await sleep(100); assert.equal(await b.run('return bdz.settings.keys.interact'), 'KeyG'); await click('Reset this page'); assert.equal(await b.run('return bdz.settings.keys.interact'), 'KeyF');
  await click('View'); await b.run(`[...document.querySelectorAll('.field')].find((f) => f.textContent.startsWith('Exact round')).querySelector('input').click()`); assert.match(await b.run<string>('return localStorage.getItem("blackout-district-zero:settings")'), /"exactAmmo":true/); await b.tap('Escape'); await sleep(100); assert.equal(await b.run('return bdz.menus.screen'), 'pause');
  await sleep(1300); await click('Resume'); await b.until('bdz.mode === "play" && document.pointerLockElement', 5); await sleep(300); assert.ok((await get<number>('g.time')) > t); done('pause freezes the game, settings are saved, keys can be changed, resume works');

  step = 'death'; await b.run(`const p = bdz.sim.player; p.health = 100; p.vest = 0; const e = bdz.sim.enemies.find((x) => !x.dead); Object.assign(p.pos, { x: e.pos.x - Math.sin(e.yaw) * 5, y: e.pos.y, z: e.pos.z - Math.cos(e.yaw) * 5 });`);
  await b.until('bdz.sim.player.dead', 45); await sleep(700); await shot('7-dying'); await b.until('bdz.menus.screen === "death"', 5); await sleep(300); await shot('8-death'); const why = await b.run<string>('return document.querySelector(".cause").textContent');
  await click('Go again with the same weapons'); await b.until('bdz.mode === "play" && document.pointerLockElement', 6); assert.deepEqual(await get('[p.health, h.slots[0]?.def.id, h.slots[1]?.def.id, g.enemies.length]'), [100, 'ar6', 'brack12', 8]); done('be killed and restart', why);

  const bad = [...new Set(b.problems)].filter((p) => !p.includes('X4122')); assert.equal(bad.length, 0, bad.join('\n')); done('no errors in the console');
} catch (e) { console.log(`FAIL at ${step}: ${(e as Error).message}`); await shot('failure'); process.exitCode = 1; if (b.problems.length) console.log([...new Set(b.problems)].join('\n').slice(0, 1500)); } finally { await b.close(); }
