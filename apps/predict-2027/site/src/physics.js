// Layout and throw physics. No drawing or browser calls, so tests can run thousands of throws in Node.
export const COLS = 7;
export const COFFIN = 3;

export function makeLayout(vw, vh) {
  const aspect = vw / vh;
  const portrait = aspect < 1.1;
  const W = portrait ? 760 : 900 * aspect;
  const H = portrait ? 760 / aspect : 900;
  const groundY = portrait ? H - Math.min(330, H * 0.2) : H - 170;
  const slingX = portrait ? 104 : Math.max(150, W * 0.13);
  const colW = portrait ? 78 : Math.min(128, (W - slingX - 190) / COLS);
  const x0 = W - 18 - colW * COLS;
  const tubeH = portrait ? 370 : 300;
  const g = 1500;
  const R = colW * 0.35;
  const sling = { x: slingX, y: groundY - (portrait ? 250 : 235), h: portrait ? 272 : 270 };
  const reach = W - 18 - slingX;
  return { W, H, portrait, groundY, sling, colW, x0, x1: x0 + colW * COLS, tubeH, topY: groundY - tubeH, g, R,
    vmax: Math.sqrt(g * reach * (portrait ? 2.2 : 1.45)), maxPull: portrait ? 120 : 160 };
}

export const colCentre = (L, c) => L.x0 + (c + 0.5) * L.colW;

// Where the coffins stand. From the fifth appeal there is one beside every other column.
export const coffinsFor = (appeal) => (appeal >= 5 ? [1, 3, 5] : [COFFIN]);

export function launch(L, pull, { appeal = 0, rng = Math.random } = {}) {
  const roll = rng();
  // How hard the coffin cheats: sometimes it behaves, and it gets greedier with every appeal.
  const cheat = appeal ? 1.4 + Math.min(appeal, 5) * 0.4 : roll < 0.35 ? 0 : roll < 0.8 ? 1.6 : 6;
  return { x: L.sling.x + pull.x, y: L.sling.y + pull.y, vx: (-pull.x / L.maxPull) * L.vmax, vy: (-pull.y / L.maxPull) * L.vmax,
    mode: 'fly', t: 0, bounces: 0, col: -1, cheat, pulling: -1, coffins: coffinsFor(appeal), teetered: false, side: 0, tip: 0, steady: rng() < 0.5, rng };
}

export function floorFor(L, b, c) { return L.groundY - (b.coffins.includes(c) ? L.colW * 0.9 : L.colW * 0.78) - L.R * 0.55; }

// Advances the ball by dt and returns what happened: bonk, teeter, drop, thud, landed, missed.
export function step(L, b, dt) {
  const ev = [];
  b.t += dt;
  if (b.mode === 'teeter') {
    b.wait -= dt;
    b.x = L.x0 + b.tip * L.colW + Math.sin(b.t * 9) * L.colW * 0.1 + (b.wait < 0.25 ? b.side * L.colW * 0.2 : 0);
    b.y = L.topY - L.R;
    if (b.wait <= 0) {
      b.col = b.tip + (b.side > 0 ? 0 : -1);
      b.mode = 'tube'; b.x = L.x0 + b.tip * L.colW + b.side * L.colW * 0.36; b.vx = b.side * 60; b.vy = 60;
      ev.push('drop');
    }
    return ev;
  }
  if (b.mode === 'landed' || b.mode === 'missed') return ev;
  b.vy += L.g * dt;

  b.pulling = -1;
  if (b.mode === 'fly' && b.cheat && b.vy > 0 && b.y > L.topY - 420 && b.y < L.topY) {
    let best = L.colW * 3.2;
    for (const c of b.coffins) {
      const d = Math.abs(colCentre(L, c) - b.x);
      if (d < best) { best = d; b.pulling = c; }
    }
    if (b.pulling >= 0) {
      // Steer towards arriving over the coffin just as the ball reaches the column tops.
      const drop = Math.max(1, L.topY - b.y);
      const left = Math.max(0.05, (-b.vy + Math.sqrt(b.vy * b.vy + 2 * L.g * drop)) / L.g);
      b.vx += ((colCentre(L, b.pulling) - b.x) / left - b.vx) * Math.min(1, b.cheat * dt);
    }
  }
  b.x += b.vx * dt; b.y += b.vy * dt;

  if (b.mode === 'tube') {
    const l = L.x0 + b.col * L.colW + L.R, r = l + L.colW - 2 * L.R;
    if (b.x < l) { b.x = l; b.vx = Math.abs(b.vx) * 0.4; }
    if (b.x > r) { b.x = r; b.vx = -Math.abs(b.vx) * 0.4; }
    const floor = floorFor(L, b, b.col);
    if (b.y > floor) {
      b.y = floor;
      if (b.coffins.includes(b.col) || ++b.bounces > 1) { b.mode = 'landed'; b.vx = b.vy = 0; ev.push('landed'); }
      else { b.vy = -Math.min(330, Math.abs(b.vy) * 0.35); b.vx *= 0.5; ev.push('thud'); }
    }
    return ev;
  }

  if (b.x < L.R) { b.x = L.R; b.vx = Math.abs(b.vx) * 0.5; ev.push('bonk'); }
  if (b.x > L.x1 - L.R) { b.x = L.x1 - L.R; b.vx = -Math.abs(b.vx) * 0.45; ev.push('bonk'); }

  if (b.x > L.x0 - L.R && b.vy > 0 && b.y > L.topY - L.R) {
    const tip = Math.min(COLS, Math.max(0, Math.round((b.x - L.x0) / L.colW)));
    const off = b.x - (L.x0 + tip * L.colW);
    // Close to the top of a divider: balance on it once, then fall to one side.
    if (!b.teetered && b.steady && b.y < L.topY + 6 && Math.abs(off) < L.colW * 0.17 && Math.abs(b.vx) < L.vmax * 0.8) {
      b.teetered = true; b.mode = 'teeter'; b.tip = tip; b.wait = 1.35; b.t = 0;
      b.side = off >= 0 ? 1 : -1;
      const greedy = [[tip, 1], [tip - 1, -1]].find(([c]) => b.coffins.includes(c));
      if (b.cheat && greedy && b.rng() < 0.6) b.side = greedy[1];
      if (tip === 0) b.side = 1; if (tip === COLS) b.side = -1;
      b.vx = b.vy = 0; ev.push('teeter');
      return ev;
    }
    if (b.y > L.topY) {
      if (b.x >= L.x0 && b.y < L.topY + 60) {
        b.col = Math.min(COLS - 1, Math.floor((b.x - L.x0) / L.colW)); b.mode = 'tube'; b.vx *= 0.3; ev.push('drop');
        return ev;
      }
      // Hit the outside of the first column.
      b.x = L.x0 - L.R; b.vx = -Math.abs(b.vx) * 0.45; ev.push('bonk');
    }
  }
  if (b.y > L.groundY - L.R) {
    b.y = L.groundY - L.R; b.vy = -Math.abs(b.vy) * 0.4; b.vx *= 0.6;
    if (++b.bounces > 2) { b.mode = 'missed'; ev.push('missed'); } else ev.push('thud');
  }
  return ev;
}
