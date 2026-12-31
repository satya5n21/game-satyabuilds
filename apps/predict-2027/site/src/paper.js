// Draws the 2027 front page. The same canvas is shown in the game and shared as an image.
const INK = '#1c1a2b', PAPER = '#f3ead4';

function wrap(g, text, max) {
  const lines = []; let line = '';
  for (const word of text.split(' ')) { const next = line ? `${line} ${word}` : word; if (g.measureText(next).width > max && line) { lines.push(line); line = word; } else line = next; }
  lines.push(line); return lines;
}
function fit(g, text, font, max, maxLines, size, min) {
  let lines;
  do { g.font = font(size); lines = wrap(g, text, max); size -= 4; } while (size > min && (lines.length > maxLines || lines.some((l) => g.measureText(l).width > max)));
  // Same number of lines, but of similar length, so no word is left alone.
  if (lines.length > 1) for (let m = max; m > max / 2; m -= 12) { const l = wrap(g, text, m); if (l.length > lines.length) break; lines = l; }
  return { lines, size: size + 4 };
}

export async function makePaper({ art, name, fate, papers, headline, stamp, late, credit }) {
  await Promise.all(['900 60px "Playfair Display"', 'italic 600 30px "Playfair Display"', '80px "UnifrakturCook"', '40px "Lilita One"'].map((f) => document.fonts.load(f))).catch(() => {});
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1350;
  const g = c.getContext('2d'), rule = (y, h = 3) => g.fillRect(50, y, 980, h);
  g.fillStyle = PAPER; g.fillRect(0, 0, 1080, 1350);
  g.globalAlpha = 0.05; g.fillStyle = '#7a5a20'; for (let i = 0; i < 900; i++) g.fillRect(Math.random() * 1080, Math.random() * 1350, 2 + Math.random() * 14, 2); g.globalAlpha = 1;
  g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.font = '700 104px "UnifrakturCook", Georgia, serif'; g.fillText('The Future Times', 540, 126);
  rule(152, 6); rule(162, 2);
  g.font = '600 25px "Playfair Display", Georgia, serif';
  g.textAlign = 'left'; g.fillText('31 December 2027', 54, 196); g.textAlign = 'center'; g.fillText('Weather: fireworks', 540, 196); g.textAlign = 'right'; g.fillText('Printed one year early', 1026, 196);
  rule(212, 2); g.textAlign = 'center';

  const [title, sub] = papers[headline].map((t) => t.replace('{N}', name.toUpperCase()));
  const big = fit(g, title, (s) => `900 ${s}px "Playfair Display", Georgia, serif`, 970, 2, 128, 40);
  let y = 212 + big.size * 0.98; for (const l of big.lines) { g.fillText(l, 540, y); y += big.size * 0.98; }
  y -= big.size * 0.98;
  const small = fit(g, sub, (s) => `italic 600 ${s}px "Playfair Display", Georgia, serif`, 940, 2, 42, 24);
  y += 30; for (const l of small.lines) { y += small.size * 1.15; g.fillText(l, 540, y); }

  // The picture fills whatever is left.
  const top = y + 32, bottom = 1172, h = bottom - top, bg = art.background;
  g.save(); g.beginPath(); g.rect(50, top, 980, h); g.clip();
  const s = Math.max(980 / bg.width, h / bg.height) * 1.1; g.drawImage(bg, 540 - bg.width * s / 2, bottom - bg.height * s, bg.width * s, bg.height * s);
  g.globalCompositeOperation = 'lighter';
  for (const [fx, fy, r, col] of [[170, 0.24, 96, fate.color], [900, 0.2, 110, '#ff5d73'], [560, 0.13, 74, '#7fd1ff']]) for (let i = 0; i < 40; i++) {
    const a = i * 0.785 + (i / 8 | 0) * 0.3, d = r * (0.3 + (i / 8 | 0) * 0.18); g.fillStyle = col; g.beginPath(); g.arc(fx + Math.cos(a) * d, top + h * fy + Math.sin(a) * d, 5, 0, 7); g.fill(); }
  g.globalCompositeOperation = 'source-over';
  const put = (im, x, base, hh) => g.drawImage(im, x - im.width * hh / im.height / 2, base - hh, im.width * hh / im.height, hh);
  const ground = bottom - 34;
  if (fate.id === 'dead') { put(art.crowd6, 730, ground, h * 0.56); put(art.coffin, 290, ground, h * 0.78); }
  else { put(art.crowd2, 905, ground, h * 0.4); put(art[fate.id], 640, ground, h * 0.6); put(art.dizzy, 260, ground, h * 0.5); }
  g.restore(); g.strokeStyle = INK; g.lineWidth = 6; g.strokeRect(50, top, 980, h);

  // Rubber stamp
  g.save(); g.font = '46px "Lilita One", sans-serif'; const w = g.measureText(stamp).width + 56; g.translate(1006 - w / 2, top + h * 0.17 + 26); g.rotate(-0.1);
  g.fillStyle = '#fff6e2'; g.strokeStyle = '#c3182f'; g.lineWidth = 8; g.beginPath(); g.roundRect(-w / 2, -42, w, 84, 12); g.fill(); g.stroke(); g.fillStyle = '#c3182f'; g.textBaseline = 'middle'; g.fillText(stamp, 0, 3); g.restore();

  g.fillStyle = INK; g.textAlign = 'center';
  const note = fit(g, late, (z) => `600 ${z}px "Playfair Display", Georgia, serif`, 960, 1, 34, 20); g.fillText(note.lines[0], 540, 1222);
  rule(1246, 2); g.font = '32px "Lilita One", sans-serif'; g.textAlign = 'left'; g.fillText(credit, 54, 1298); g.textAlign = 'right'; g.fillText('game.satyabuilds.com/predict-2027', 1026, 1298);
  return { canvas: c, alt: `Front page of The Future Times, 31 December 2027. ${title}. ${sub}. Stamp: ${stamp}. ${late}` };
}
