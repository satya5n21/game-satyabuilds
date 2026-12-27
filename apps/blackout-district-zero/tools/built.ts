/** Serves the production build for a moment and checks that it starts and plays. Run after `npm run build`. */
import { preview } from 'vite';
import { Browser, sleep } from './browser.ts';

// The next free port is taken when another project uses this one.
const server = await preview({ preview: { port: 5290, strictPort: false } }), b = await Browser.open(server.resolvedUrls!.local[0]);
try {
  const t = Date.now(); await b.until('document.querySelector(".menu h1") && !document.querySelector(".loading:not(.gone)")'); const load = Date.now() - t;
  const p = await b.run<number[]>(`const r = [...document.querySelectorAll('button')].find((x) => x.textContent === 'Training yard').getBoundingClientRect(); return [r.x + 20, r.y + 12]`);
  await b.mouse('mouseMoved', p[0], p[1]); await b.mouse('mousePressed', p[0], p[1], 'left'); await b.mouse('mouseReleased', p[0], p[1], 'left');
  await b.until('document.pointerLockElement', 5); await sleep(1200); if (process.argv[2]) await b.shot(process.argv[2]);
  const bad = [...new Set(b.problems)].filter((x) => !x.includes('X4122')), dev = await b.run<boolean>('return "bdz" in window || "dev" in window');
  console.log(`loaded in ${load} ms, mouse captured, dev helpers ${dev ? 'LEAKED into the build' : 'absent'}, ${bad.length ? `problems: ${bad.join('\n')}` : 'no errors'}`); if (bad.length || dev) process.exitCode = 1;
} finally { await b.close(); await new Promise((r) => server.httpServer.close(r)); process.exit(); }
