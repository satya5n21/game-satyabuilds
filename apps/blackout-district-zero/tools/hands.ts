/** Photographs the Vesk-9 and its arms at chosen moments of every movement. `node tools/hands.ts <folder> [group,...]`; the dev server must be running. */
import { mkdirSync } from 'node:fs';
import { Browser, sleep } from './browser.ts';

const [out = 'hands', only] = process.argv.slice(2); mkdirSync(out, { recursive: true });
/** Name, then the state of the hands. */
const POSES: Record<string, object[]> = {
  still: [{ state: 'ready' }, { state: 'ready', ads: 1 }, { state: 'ready', sinceShot: 0.03 }, { state: 'ready', ads: 1, sinceShot: 0.03 }, { state: 'ready', ads: 0.5 }],
  draw: [0.1, 0.3, 0.5, 0.7, 0.9].map((q) => ({ state: 'draw', dur: 0.42, t: 0.42 * q })),
  reload: [0.15, 0.3, 0.42, 0.55, 0.68, 0.85, 0.98, 1.1, 1.2, 1.4, 1.6].map((t) => ({ state: 'reload', dur: 1.7, t, seq: 'tactical' })),
  empty: [0.4, 1.05, 1.3, 1.5, 1.66, 1.8, 2.0, 2.2].map((t) => ({ state: 'reload', dur: 2.25, t, seq: 'empty' })),
  inspect: [0.08, 0.2, 0.35, 0.5, 0.62, 0.75, 0.88].map((q) => ({ state: 'inspect', dur: 6, t: 6 * q })),
  check: [0.2, 0.45, 0.7, 0.9, 1.2].map((t) => ({ state: 'check', dur: 1.5, t })), chamber: [0.08, 0.2, 0.26, 0.4, 0.55].map((t) => ({ state: 'chamber', dur: 0.6, t })),
  run: [0, 0.5, 1, 1.5].map((stride) => ({ state: 'ready', run: true, stride })),
};
const b = await Browser.open('http://localhost:5188/', { width: 1280, height: 720 });
try {
  await b.until('window.bdz && bdz.mode === "title" && !document.querySelector(".loading:not(.gone)")', 90);
  await b.run(`[...document.querySelectorAll('button')].find((x) => x.textContent === 'Training yard').click()`); await b.until('bdz.mode === "play"', 20);
  await b.run(`bdz.start(['vesk9']); bdz.sim.enemies = []; bdz.sim.squads = []; Object.assign(bdz.sim.player.pos, { x: -34, y: 0.05, z: 6 }); bdz.sim.player.yaw = 0.35; bdz.sim.player.pitch = 0; document.querySelector('#ui').style.opacity = 0;`); await sleep(1200);
  await b.run(`const h = bdz.sim.player.hands, w = h.weapon, m = w.mag, still = h.update; bdz.hold = (s) => { h.update = () => { Object.assign(h, { ads: 0, sinceShot: 9, t: 0, dur: 0 }, s, { seq: s.seq ? w.def.reload[s.seq] : null }); w.mag = s.seq && s.t >= h.seq.magOut && s.t < h.seq.magIn ? null : m; w.chambered = !(s.seq === 'empty' && s.t < h.seq.bolt); bdz.sim.player.sprinting = !!s.run; if (s.run) bdz.sim.player.stride = s.stride; }; };`);
  for (const [group, list] of Object.entries(POSES)) if (!only || only.split(',').includes(group)) for (const [i, s] of list.entries()) { await b.run(`bdz.hold(${JSON.stringify(s)})`); await sleep(s && 'run' in s ? 700 : 260); await b.shot(`${out}/${group}-${i}.jpg`); }
  console.log([...new Set(b.problems)].filter((p) => !p.includes('X4122')).join('\n') || 'no errors in the console');
} finally { await b.close(); }
