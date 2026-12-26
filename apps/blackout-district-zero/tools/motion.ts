/** Plays real reloads and healing with every simple weapon and reports how fast the hands move, to find jumps. `node tools/motion.ts [weapon,...]`; the dev server must be running. */
import { Browser, sleep } from './browser.ts';

const b = await Browser.open('http://localhost:5190/', { width: 960, height: 540 }), LIMIT = 9; let bad = 0;
try {
  await b.until('window.bdz && bdz.mode === "title" && !document.querySelector(".loading:not(.gone)")', 90);
  await b.run(`[...document.querySelectorAll('button')].find((x) => x.textContent === 'Training yard').click()`); await b.until('bdz.mode === "play"', 20);
  // Speed of both hands relative to the eye, per frame, while either end of the step is in view, with the state the hands were in.
  await b.run(`const v = bdz.hands, old = v.update.bind(v), last = {}; window.moves = []; v.update = (g, w, f, l, dt) => { old(g, w, f, l, dt); const h = g.player.hands; for (const s of ['L', 'R']) { const e = v.arms.bones.get('Hand_' + s).matrix.elements, p = [e[12], e[13], e[14]], q = last[s], on = v.arms.group.visible, seen = (c) => c[1] > c[2] * 0.49 - 0.1; if (q && on && last.on && dt > 0.004 && (seen(p) || seen(q))) moves.push([Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / dt, h.state, +h.t.toFixed(3), s, last.state]); last[s] = p; } last.on = v.arms.group.visible; last.state = h.state; };`);
  for (const id of (process.argv[2] ?? 'ar6,brack12,tarnp9').split(',')) {
    await b.run(`bdz.start(['${id}']); bdz.sim.enemies = []; bdz.sim.squads = [];`); await b.until(`bdz.sim.player.hands.state === 'ready' && bdz.sim.player.hands.weapon?.def.id === '${id}'`, 6); await sleep(300);
    const press = async (code: string, wait: number): Promise<void> => { await b.tap(code); await sleep(wait); };
    for (const [name, prepare, key, wait] of [['reload', 'w.mag ? (w.mag.rounds = 5) : (w.tube = 2)', 'KeyR', id === 'brack12' ? 4200 : 2500], ['empty reload', 'w.chambered = false; w.mag ? (w.mag.rounds = 0) : (w.tube = 0)', 'KeyR', id === 'brack12' ? 5200 : 3300], ['check', '0', 'KeyT', 1800], ['inspect', '0', 'KeyV', 3700], ['bandage', 'bdz.sim.player.bleeding = true', 'Digit4', 3300], ['medkit', 'bdz.sim.player.health = 40', 'Digit5', 5400]] as const) {
      await b.run(`const h = bdz.sim.player.hands, w = h.weapon; ${prepare}; moves.length = 0;`); await press(key, wait);
      const r = await b.run<{ n: number; top: [number, string, number, string, string][]; states: string[] }>(`return { n: moves.length, states: [...new Set(moves.map((m) => m[1]))], top: [...moves].sort((a, b) => b[0] - a[0]).slice(0, 3) }`), worst = r.top[0]?.[0] ?? 0;
      const did = r.states.includes(name.includes('reload') ? (id === 'brack12' ? 'shell' : 'reload') : name === 'bandage' || name === 'medkit' ? 'use' : name); if (worst > LIMIT || !did) bad++; console.log(!did ? 'NOT DONE' : worst > LIMIT ? 'JUMP' : 'ok  ', id.padEnd(8), name.padEnd(13), `${r.n} samples, states ${r.states.join(' ')}, fastest ${r.top.map((m) => `${m[0].toFixed(1)} m/s ${m[3]} ${m[1]} ${m[2]}`).join('; ')}`);
    }
  }
  console.log([...new Set(b.problems)].filter((p) => !p.includes('X4122')).join('\n') || 'no errors in the console'); if (bad) process.exitCode = 1;
} finally { await b.close(); }
