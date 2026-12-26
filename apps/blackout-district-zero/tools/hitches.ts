/** Finds which part of a frame causes hitches while the bot plays. `node tools/hitches.ts [seconds]`; the dev server must be running. */
import { Browser, sleep } from './browser.ts';

const seconds = Number(process.argv[2] ?? 20), b = await Browser.open('http://localhost:5190/?bot=' + (process.argv[3] ?? 'yard'), { uncapped: false });
try {
  await b.until('window.bdz && bdz.mode === "play"');
  await b.run(`const acc = window.acc = {}, rows = window.rows = [], wrap = (o, k, name) => { const f = o[k]; o[k] = function (...a) { const t = performance.now(); try { return f.apply(this, a); } finally { acc[name] = (acc[name] ?? 0) + performance.now() - t; } }; };
    wrap(bdz, 'begin', 'restart'); wrap(bdz.cast, 'update', 'bodies'); wrap(bdz.effects, 'update', 'effects'); wrap(bdz.hands, 'update', 'hands'); wrap(bdz.post, 'render', 'render'); wrap(bdz.hud, 'update', 'hud'); wrap(bdz.sound, 'handle', 'sound'); wrap(bdz.sound, 'update', 'soundUpdate'); wrap(bdz.world, 'update', 'world');
    const P = Object.getPrototypeOf(bdz.sim); wrap(P, 'update', 'sim'); wrap(P, 'path', 'path'); wrap(P, 'lightAt', 'lightAt'); wrap(bdz.bot, 'drive', 'bot');
    const N = Object.getPrototypeOf(bdz.sim.nav); for (const k of ['within', 'nearest', 'path']) wrap(N, k, 'nav.' + k); const E = Object.getPrototypeOf(bdz.sim.enemies[0]); wrap(E, 'update', 'enemy');
    const f = bdz.frame; bdz.frame = function (n) { for (const k in acc) delete acc[k]; const t = performance.now(); f.call(this, n); const d = performance.now() - t; if (d > 7) rows.push([+d.toFixed(1), +this.sim.time.toFixed(1), Object.entries(acc).filter((e) => e[1] > 1).sort((x, y) => y[1] - x[1]).map((e) => e[0] + ' ' + e[1].toFixed(1)).join(', ')]); };`);
  await sleep(seconds * 1000);
  for (const r of (await b.run<[number, number, string][]>('return rows')).sort((x, y) => y[0] - x[0]).slice(0, 25)) console.log(`${r[0]} ms at ${r[1]} s: ${r[2]}`);
} finally { await b.close(); }
