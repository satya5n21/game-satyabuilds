/** Photographs fixed Downtown views and measures frame times at each, for before and after comparisons. `node tools/street.ts <folder> [quality]`; the dev server must be running. */
import { mkdirSync } from 'node:fs';
import { Browser, sleep } from './browser.ts';

const [out = 'street', quality = 'medium'] = process.argv.slice(2); mkdirSync(out, { recursive: true });
/** x, y, z of the feet, then the point looked at. */
const VIEWS: Record<string, number[]> = {
  harrow: [-24, 0, -1, -10, 1.2, -1.5], crossing: [-14, 0, 0.5, 12, 1.4, -3], flats: [-8, 0, 1, -30, 3, -6.2], alley: [-26, 0, 23, -44, 1, 22.4],
  lot: [25, 0, -39, 38, 1, -44], garage: [17, 0.06, -13, 36, 1, -22], gate: [-46, 0, 0, -56, 1, 0.5], room: [-36, 0.12, -13, -43, 1, -8], roof: [-23.5, 9.72, -17.4, -20.6, 10.2, -20.8], wreck: [-11.5, 0, 0.6, -15.6, 0.6, -2.3], sedan: [-23, 0, 5.4, -26.4, 0.6, 2.4], shed: [-48.5, 0, -28.5, -52.2, 1.2, -31],
};
const b = await Browser.open('http://localhost:5188/', { uncapped: true });
try {
  await b.until('window.bdz && bdz.mode === "title" && !document.querySelector(".loading:not(.gone)")', 90);
  console.log('loaded in', (await b.run<number>('return performance.now()') / 1000).toFixed(1), 's at most');
  await b.run(`bdz.settings.autoScale = false; bdz.settings.quality = '${quality}'; bdz.apply(); [...document.querySelectorAll('button')].find((x) => x.textContent.trim().startsWith('New game')).click()`);
  await b.until('bdz.mode === "play" && bdz.place === "hideout"', 40);
  await b.run(`const a = bdz, P = a.profile.constructor; for (let s = 1; s < 400; s++) { const p = P.fresh(s, a.district.places); p.forecast = 'overcast'; a.profile = p; a.syncBoard(); const c = p.contracts.find((c) => c.zone === 'downtown'); if (!c) continue; p.accepted = c.id; await a.deploy(a.district.entries.find((e) => e.zone === 'downtown').id); return; }`);
  await b.until('bdz.mode === "play" && bdz.place === "district"', 60); await b.run('bdz.sim.enemies = []; bdz.sim.squads = []; document.querySelector("#ui").style.opacity = 0');
  for (const [name, [x, y, z, tx, ty, tz]] of Object.entries(VIEWS)) {
    await b.run(`const p = bdz.sim.player; p.pos.x = ${x}; p.pos.y = ${y}; p.pos.z = ${z}; p.yaw = Math.atan2(${x - tx}, ${z - tz}); p.pitch = Math.atan2(${ty - y - 1.62}, ${Math.hypot(tx - x, tz - z)});`);
    await sleep(900); await b.run('bdz.stats.frames.length = 0'); await sleep(1800);
    const f = await b.run<object>('const f = [...bdz.stats.frames].sort((x, y) => x - y); return { p50: +f[f.length >> 1].toFixed(1), p95: +f[Math.floor(f.length * 0.95)].toFixed(1), calls: bdz.info.calls, triangles: bdz.info.triangles }');
    await b.shot(`${out}/${name}.jpg`); console.log(name.padEnd(9), JSON.stringify(f));
  }
  const bad = [...new Set(b.problems)].filter((p) => !p.includes('X4122')); console.log(bad.length ? bad.join('\n') : 'no errors in the console');
} finally { await b.close(); }
