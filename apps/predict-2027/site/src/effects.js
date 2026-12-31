// Fireworks, name written in sparks, and confetti.
const COLORS = ['#ffd84d', '#ff5d73', '#7fd1ff', '#8fe388', '#c79bff', '#ff9f43', '#ffffff'];
const pick = (a) => a[(Math.random() * a.length) | 0];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function makeEffects() {
  let sparks = [], rockets = [], confetti = [];
  const fx = {
    rate: 0, big: false, onBoom: () => {}, wait: 0,
    clear() { sparks = []; rockets = []; confetti = []; fx.rate = 0; },
    burst(x, y, size = 1) {
      if (sparks.length > 1100) return;
      const c = pick(COLORS), c2 = pick(COLORS), n = 46 * size | 0, ring = Math.random() < 0.35;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283, v = (ring ? 260 : 80 + Math.random() * 230) * (0.7 + size * 0.35);
        sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, k: 0.55 + Math.random() * 0.4, c: i % 3 ? c : c2, r: 3 + Math.random() * 3 });
      }
      fx.onBoom(size);
    },
    spell(text, L) {
      const c = document.createElement('canvas'), g = c.getContext('2d');
      c.width = 600; c.height = 130;
      let px = 110; if ('letterSpacing' in g) g.letterSpacing = '12px'; g.font = `900 ${px}px "Lilita One", sans-serif`;
      while (g.measureText(text).width > 580 && px > 20) { px -= 4; g.font = `900 ${px}px "Lilita One", sans-serif`; }
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 300, 68);
      const d = g.getImageData(0, 0, 600, 130).data, pts = [], scale = Math.min(L.W * 0.86 / 600, 1.6);
      for (let y = 0; y < 130; y += 8) for (let x = 0; x < 600; x += 8) if (d[(y * 600 + x) * 4 + 3] > 120) pts.push([x, y]);
      const cy = L.H * (L.portrait ? 0.24 : 0.17);
      for (const [x, y] of pts) sparks.push({ x: L.W / 2, y: cy, vx: 0, vy: 0, tx: L.W / 2 + (x - 300) * scale, ty: cy + (y - 65) * scale,
        hold: 2.6 + Math.random() * 0.8, life: 1, k: 0.6, c: COLORS[(x / 60 | 0) % 3], r: 3.1 * scale });
      fx.onBoom(2);
    },
    party(L, n = 140) {
      for (let i = 0; i < n; i++) {
        const left = i % 2;
        confetti.push({ x: left ? -10 : L.W + 10, y: L.H * (0.5 + Math.random() * 0.3), vx: (left ? 1 : -1) * (200 + Math.random() * L.W * 0.7), vy: -500 - Math.random() * 700,
          a: Math.random() * 6, s: 9 + Math.random() * 9, c: pick(COLORS), w: 4 + Math.random() * 8 });
      }
    },
    update(dt, L) {
      if (fx.rate) {
        fx.wait -= dt;
        if (fx.wait <= 0) {
          fx.wait = (calm ? 2.5 : 1) * (0.4 + Math.random() * 0.8) / fx.rate;
          rockets.push({ x: L.W * (0.06 + Math.random() * 0.88), y: L.groundY - 40, ty: L.H * (0.07 + Math.random() * 0.34), vx: (Math.random() - 0.5) * 80 });
        }
      }
      rockets = rockets.filter((r) => {
        r.y -= 900 * dt; r.x += r.vx * dt;
        if (Math.random() < 0.6) sparks.push({ x: r.x, y: r.y + 10, vx: 0, vy: 60, life: 0.5, k: 1.6, c: '#ffe9a8', r: 2.5 });
        if (r.y > r.ty) return true;
        fx.burst(r.x, r.y, fx.big ? 1.6 : 1); return false;
      });
      sparks = sparks.filter((p) => {
        if (p.hold > 0) { p.hold -= dt; const k = Math.min(1, dt * 6); p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k; return true; }
        p.vx *= 1 - 1.5 * dt; p.vy = p.vy * (1 - 1.5 * dt) + 190 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= p.k * dt;
        return p.life > 0;
      });
      confetti = confetti.filter((c) => {
        c.vx *= 1 - 1.4 * dt; c.vy = Math.min(150, c.vy + 900 * dt); c.a += c.w * dt; c.x += (c.vx + Math.sin(c.a) * 40) * dt; c.y += c.vy * dt;
        return c.y < L.H + 20;
      });
    },
    drawSky(g) {
      g.save(); g.globalCompositeOperation = 'lighter';
      for (const p of sparks) { g.globalAlpha = Math.max(0, Math.min(1, p.life * 1.4)); g.fillStyle = p.c; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.283); g.fill(); }
      g.globalAlpha = 1; g.fillStyle = '#fff3c4';
      for (const r of rockets) { g.beginPath(); g.arc(r.x, r.y, 5, 0, 6.283); g.fill(); }
      g.restore();
    },
    drawConfetti(g) {
      for (const c of confetti) { g.save(); g.translate(c.x, c.y); g.rotate(c.a * 0.4); g.scale(1, Math.cos(c.a)); g.fillStyle = c.c; g.fillRect(-c.s / 2, -c.s / 3, c.s, c.s * 0.66); g.restore(); }
    },
  };
  return fx;
}
