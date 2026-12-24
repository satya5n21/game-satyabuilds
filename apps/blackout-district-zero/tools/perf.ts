/** Lets the bot play and reports frame times. `node tools/perf.ts [seconds] [quality] [uncapped|capped] [yard|district]`; the dev server must be running. */
import { Browser, sleep } from './browser.ts';

const [seconds = '30', quality = 'medium', mode = 'uncapped', place = 'yard'] = process.argv.slice(2);
const b = await Browser.open('http://localhost:5188/?bot=' + place, { uncapped: mode === 'uncapped' });
try {
  await b.until('window.bdz && bdz.mode === "play"');
  await b.run(`bdz.settings.quality = '${quality}'; bdz.settings.autoScale = false; bdz.apply(); bdz.stats.frames.length = bdz.stats.script.length = 0;`);
  await sleep(1500); await b.run('bdz.stats.frames.length = bdz.stats.script.length = 0;');
  // Counted from outside, because every restart makes a new simulation.
  await b.run(`window.tally = { rounds: 0, kills: 0, shots: 0 }; const begin = bdz.begin; bdz.begin = function (...a) { tally.rounds++; tally.kills += this.sim.kills; tally.shots += this.sim.shotsFired; return begin.apply(this, a); };`);
  const heap = await b.run<number>('return Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1e6)');
  await sleep(Number(seconds) * 1000);
  const r = await b.run<object>(`const q = (a, p) => +[...a].sort((x, y) => x - y)[Math.floor(a.length * p)].toFixed(2), s = bdz.stats, gl = bdz.renderer.getContext();
    return { gpu: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL), size: bdz.info.w + 'x' + bdz.info.h, frames: s.frames.length, average: +(1000 / (s.frames.reduce((a, c) => a + c, 0) / s.frames.length)).toFixed(1),
      frame: { p50: q(s.frames, 0.5), p95: q(s.frames, 0.95), p99: q(s.frames, 0.99), max: q(s.frames, 0.99999) }, script: { p50: q(s.script, 0.5), p95: q(s.script, 0.95), p99: q(s.script, 0.99), max: q(s.script, 0.99999) },
      slow: { over20ms: s.frames.filter((x) => x > 20).length, over33ms: s.frames.filter((x) => x > 33.4).length }, calls: bdz.info.calls, triangles: bdz.info.triangles, programs: bdz.info.programs, heapMB: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1e6) }`);
  console.log(quality, JSON.stringify(r)); console.log(`heap at start ${heap} MB, bot: ${JSON.stringify(await b.run('return { restarts: tally.rounds, kills: tally.kills + bdz.sim.kills, shots: tally.shots + bdz.sim.shotsFired }'))}`); const bad = [...new Set(b.problems)].filter((p) => !p.includes('X4122')); console.log(bad.length ? `problems: ${bad.join('\n')}` : 'no errors in the console');
} finally { await b.close(); }
