// Throws thousands of balls at several screen shapes: every throw must end, and the
// official throw must be able to reach every column. Appeals are rigged on purpose, so they are only checked for ending.
import { makeLayout, launch, step, COLS } from '../site/src/physics.js';
let bad = 0;
for (const [w, h] of [[1280, 720], [1024, 600], [1920, 900], [812, 375], [768, 1024], [375, 812], [360, 640]]) {
  const L = makeLayout(w, h);
  for (const appeal of [0, 3, 6]) {
    const n = 4000, count = Array(COLS).fill(0); let miss = 0, stuck = 0, teeter = 0, time = 0;
    for (let i = 0; i < n; i++) {
      const a = (25 + Math.random() * 45) * Math.PI / 180, p = L.maxPull * (0.55 + Math.random() * 0.45);
      const b = launch(L, { x: -Math.cos(a) * p, y: Math.sin(a) * p }, { appeal });
      let t = 0;
      while (b.mode !== 'landed' && b.mode !== 'missed' && t < 15) { if (step(L, b, 1 / 240).includes('teeter')) teeter++; t += 1 / 240; }
      time += t;
      if (b.mode === 'landed') count[b.col]++; else if (b.mode === 'missed') miss++; else stuck++;
    }
    const reachable = appeal > 0 || count.every((c) => c > 0);
    if (stuck || !reachable) bad++;
    console.log(`${w}x${h} appeal ${appeal}  cols ${count.map((c) => (c / (n - miss) * 100).toFixed(0).padStart(3)).join('')} %  miss ${(miss / n * 100).toFixed(0)}%  teeter ${(teeter / n * 100).toFixed(0)}%  stuck ${stuck}  ${(time / n).toFixed(1)}s`);
  }
}
console.log(bad ? `FAIL ${bad}` : 'PASS'); process.exit(bad ? 1 : 0);
