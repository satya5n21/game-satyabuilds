/** Photographs attachments on a weapon in the player's hands. `node tools/parts.ts <folder> [weapon]`; the dev server must be running. */
import { mkdirSync } from 'node:fs';
import { ACCEPTS, PARTS } from '../src/data/attachments.ts';
import type { WeaponId } from '../src/data/weapons.ts';
import { Browser, sleep } from './browser.ts';

const [out = 'parts', only = ''] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const b = await Browser.open('http://localhost:5190/', { width: 960, height: 540 });
try {
  await b.until('window.bdz && bdz.mode === "title" && !document.querySelector(".loading:not(.gone)")', 60);
  await b.run(`[...document.querySelectorAll('button')].find((x) => x.textContent === 'Training yard').click()`); await b.until('bdz.mode === "play"', 20);
  for (const id of Object.keys(ACCEPTS).filter((w) => !only || w === only) as WeaponId[]) {
    await b.run(`bdz.start(['${id}']); bdz.sim.enemies = []; bdz.sim.squads = []; Object.assign(bdz.sim.player.pos, { x: -34, y: 0.05, z: 6 }); bdz.sim.player.yaw = 0.35; bdz.sim.player.pitch = 0; document.querySelector('#ui').style.opacity = 0;
      const h = bdz.sim.player.hands; bdz.hold = (s) => { h.update = () => { Object.assign(h, { state: 'ready', ads: 0, sinceShot: 9, t: 0, dur: 0, pump: -1, using: null }, s); }; };`);
    const sights = ACCEPTS[id].filter((p) => PARTS[p].slot === 'sight'), rest = Object.fromEntries(ACCEPTS[id].filter((p) => PARTS[p].slot !== 'sight').map((p) => [PARTS[p].slot, p]));
    for (const s of ['', ...sights]) {
      const parts = s ? { ...rest, sight: s } : rest;
      await b.run(`const m = await import('/src/sim/armoury.ts'), w = bdz.sim.player.hands.weapon; m.fit(w, 'sight', null); for (const [k, v] of Object.entries(${JSON.stringify(parts)})) m.fit(w, k, v); bdz.hold({})`); await sleep(700); await b.shot(`${out}/${id}-${s || 'irons'}-hip.jpg`);
      await b.run('bdz.hold({ ads: 1 })'); await sleep(700); await b.shot(`${out}/${id}-${s || 'irons'}-aim.jpg`);
    }
  }
  console.log([...new Set(b.problems)].filter((p) => !p.includes('X4122')).join('\n') || 'no errors in the console');
} finally { await b.close(); }
