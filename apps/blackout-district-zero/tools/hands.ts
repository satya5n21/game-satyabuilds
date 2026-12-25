/**
 * Photographs a weapon and the arms at chosen moments of every movement.
 * `node tools/hands.ts <folder> [weapon] [group,...] [outside]`; the dev server must be running. `outside` looks from the left and below instead of through the player's eyes.
 */
import { mkdirSync } from 'node:fs';
import { WEAPONS, type WeaponId } from '../src/data/weapons.ts';
import { Browser, sleep } from './browser.ts';

const [out = 'hands', id = 'vesk9', only = '', from = ''] = process.argv.slice(2), w = WEAPONS[id as WeaponId], r = w.reload; mkdirSync(out, { recursive: true });
const at = (dur: number, parts: number[], s: object): object[] => parts.map((q) => ({ ...s, dur, t: dur * q }));
/** Name, then the state of the hands. */
const POSES: Record<string, object[]> = {
  still: [{ state: 'ready' }, { state: 'ready', ads: 1 }, { state: 'ready', sinceShot: 0.03 }, { state: 'ready', ads: 1, sinceShot: 0.03 }, { state: 'ready', ads: 0.5 }],
  draw: at(w.handling.draw, [0.25, 0.5, 0.75], { state: 'draw' }), inspect: at(w.handling.inspect ?? 3.4, [0.1, 0.25, 0.4, 0.5, 0.62, 0.8], { state: 'inspect' }), check: at(1.5, [0.13, 0.3, 0.47, 0.6, 0.8], { state: 'check' }),
  run: [0, 0.5, 1, 1.5].map((stride) => ({ state: 'ready', run: true, stride })),
  bandage: at(2.6, [0.06, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9], { state: 'use', using: { kind: 'bandage', id: 'bandage' } }), medkit: at(4.6, [0.05, 0.12, 0.2, 0.3, 0.5, 0.8, 0.95], { state: 'use', using: { kind: 'medkit', id: 'medkit' } }),
  food: ['ration', 'peaches', 'cola'].flatMap((f) => at(2.4, [0.3, 0.48], { state: 'use', using: { kind: 'food', id: f } })),
  ...(r.type === 'magazine'
    ? { reload: at(r.tactical.dur, [0.09, 0.18, 0.25, 0.33, 0.4, 0.5, 0.58, 0.65, 0.72, 0.85], { state: 'reload', seq: 'tactical' }), empty: at(r.empty.dur, [0.4, 0.55, 0.63, 0.7, 0.76, 0.82, 0.9], { state: 'reload', seq: 'empty' }), chamber: at(r.chamber, [0.1, 0.25, 0.4, 0.55, 0.8], { state: 'chamber' }) }
    : { reload: [...at(r.start, [0.4, 0.8], { state: 'shellStart' }), ...at(r.shell, [0.15, 0.3, 0.45, 0.55, 0.62, 0.75, 0.9], { state: 'shell' }), ...at(r.end, [0.4, 0.8], { state: 'shellEnd' })], pump: [0.1, 0.2, 0.3, 0.45].map((q) => ({ state: 'ready', pump: r.pump * q, sinceShot: 0.3 })) }),
};
const b = await Browser.open('http://localhost:5188/', { width: 1280, height: 720 });
try {
  await b.until('window.bdz && bdz.mode === "title" && !document.querySelector(".loading:not(.gone)")', 90);
  await b.run(`[...document.querySelectorAll('button')].find((x) => x.textContent === 'Training yard').click()`); await b.until('bdz.mode === "play"', 20);
  await b.run(`bdz.start(['${id}']); bdz.sim.enemies = []; bdz.sim.squads = []; Object.assign(bdz.sim.player.pos, { x: -34, y: 0.05, z: 6 }); bdz.sim.player.yaw = 0.35; bdz.sim.player.pitch = 0; document.querySelector('#ui').style.opacity = 0;`); await sleep(1200);
  await b.run(`const h = bdz.sim.player.hands, w = h.weapon, m = w.mag; bdz.hold = (s) => { h.update = () => { Object.assign(h, { ads: 0, sinceShot: 9, t: 0, dur: 0, pump: -1, using: null }, s, { seq: s.seq ? w.def.reload[s.seq] : null }); w.mag = s.seq && s.t >= h.seq.magOut && s.t < h.seq.magIn ? null : m; w.chambered = !(s.seq === 'empty' && s.t < h.seq.bolt); bdz.sim.player.sprinting = !!s.run; if (s.run) bdz.sim.player.stride = s.stride; }; };`);
  if (from) await b.run(`const v = bdz.hands, cam = v.camera, Q = cam.quaternion.constructor, V = cam.position.constructor, old = v.update.bind(v); v.update = (...a) => { old(...a); const base = cam.quaternion.clone(), eye = new V(${from === 'right' ? '0.55, 0.05, -0.2' : from === 'under' ? '-0.3, -0.45, -0.75' : from === 'top' ? '-0.05, 0.5, -0.3' : '-0.6, -0.05, -0.45'}), to = new V(0.05, -0.16, -0.4); const c = cam.clone(); c.position.copy(eye); c.up.set(0, 1, ${from === 'top' ? -1 : 0}); c.lookAt(to); cam.position.copy(eye).applyQuaternion(base); cam.quaternion.copy(base).multiply(c.quaternion); };`);
  for (const [group, list] of Object.entries(POSES)) if (!only || only.split(',').includes(group)) for (const [i, s] of list.entries()) { await b.run(`bdz.hold(${JSON.stringify(s)})`); await sleep('run' in s ? 700 : 'using' in s ? 200 : 450); await b.shot(`${out}/${group}-${i}.jpg`); }
  console.log([...new Set(b.problems)].filter((p) => !p.includes('X4122')).join('\n') || 'no errors in the console');
} finally { await b.close(); }
