// The world is a 2D grid of 1 m cells. Each open cell has a floor height, a ceiling height,
// a zone and a tint. Rooms are carved by hand; the halls between them are generated from a seed.
import { WATER, DRY, SHALLOW, STEP, DEEP, MAP_W, MAP_H } from './config.js';
import { mulberry32, shuffle, pick } from './rng.js';

const T = {
  cream: [1.0, 0.97, 0.91],
  white: [0.97, 0.97, 0.95],
  aqua: [0.84, 0.95, 0.96],
  mint: [0.91, 0.98, 0.94],
  sand: [1.0, 0.93, 0.82],
  blush: [1.0, 0.92, 0.89],
  deck: [1.0, 0.95, 0.88],
  sky: [0.9, 0.95, 1.0],
};

export class Grid {
  constructor(W, H) {
    this.W = W;
    this.H = H;
    const n = W * H;
    this.solid = new Uint8Array(n).fill(1);
    this.floor = new Float32Array(n).fill(DRY);
    this.ceil = new Float32Array(n).fill(3);
    this.zone = new Uint8Array(n);
    this.calm = new Uint8Array(n);
    this.tint = new Float32Array(n * 3).fill(1);
  }

  i(x, z) {
    return z * this.W + x;
  }

  inside(x, z) {
    return x >= 0 && z >= 0 && x < this.W && z < this.H;
  }

  isSolid(x, z) {
    return !this.inside(x, z) || this.solid[this.i(x, z)] === 1;
  }

  rect(x0, z0, x1, z1, fn) {
    for (let z = Math.max(0, z0); z < Math.min(this.H, z1); z++) {
      for (let x = Math.max(0, x0); x < Math.min(this.W, x1); x++) fn(this.i(x, z), x, z);
    }
  }

  setTint(i, c) {
    this.tint[i * 3] = c[0];
    this.tint[i * 3 + 1] = c[1];
    this.tint[i * 3 + 2] = c[2];
  }

  carve(x0, z0, x1, z1, o = {}) {
    this.rect(x0, z0, x1, z1, (i) => {
      this.solid[i] = 0;
      if (o.floor !== undefined) this.floor[i] = o.floor;
      if (o.ceil !== undefined) this.ceil[i] = o.ceil;
      if (o.zone !== undefined) this.zone[i] = o.zone;
      if (o.calm !== undefined) this.calm[i] = o.calm;
      if (o.tint) this.setTint(i, o.tint);
    });
  }

  fill(x0, z0, x1, z1) {
    this.rect(x0, z0, x1, z1, (i) => {
      this.solid[i] = 1;
    });
  }

  cellFloor(x, z) {
    return this.isSolid(x, z) ? Infinity : this.floor[this.i(x, z)];
  }

  floorAt(wx, wz) {
    return this.cellFloor(Math.floor(wx), Math.floor(wz));
  }

  zoneAt(wx, wz) {
    const x = Math.floor(wx);
    const z = Math.floor(wz);
    return this.isSolid(x, z) ? 0 : this.zone[this.i(x, z)];
  }

  ceilAt(wx, wz) {
    const x = Math.floor(wx);
    const z = Math.floor(wz);
    return this.isSolid(x, z) ? 0 : this.ceil[this.i(x, z)];
  }

  isWater(x, z) {
    return !this.isSolid(x, z) && this.floor[this.i(x, z)] < WATER - 0.01;
  }
}

// A pool with a one-cell step ring around a deep middle.
function pool(g, x0, z0, x1, z1, ring = true) {
  g.rect(x0, z0, x1, z1, (i, x, z) => {
    const edge = ring && (x === x0 || x === x1 - 1 || z === z0 || z === z1 - 1);
    g.floor[i] = edge ? STEP : DEEP;
    g.setTint(i, T.aqua);
  });
}

function lamp(L, x, z, y, w = 1.2, d = 0.6, strength = 1) {
  L.lamps.push({ x, y, z, w, d, strength });
}

// Loungers face along (sin rot, cos rot). Their footprint is 0.75 m wide and 1.95 m long.
function lounger(L, x, z, y, rot, color) {
  L.loungers.push({ x, z, y, rot, color });
}

function buildShallows(g, L) {
  const x0 = 6;
  const z0 = 40;
  const x1 = 44;
  const z1 = 72;
  g.carve(x0, z0, x1, z1, { floor: SHALLOW, ceil: 3.4, zone: 1, tint: T.cream });
  g.rect(x0, z0, x1, z1, (i, x, z) => {
    if (x < x0 + 2 || x >= x1 - 2 || z < z0 + 2 || z >= z1 - 2) g.floor[i] = DRY;
  });

  // The spawn pool sits under a raised, brighter ceiling.
  pool(g, 17, 51, 29, 61);
  g.rect(16, 50, 30, 62, (i) => {
    g.ceil[i] = 4.8;
  });
  pool(g, 33, 43, 41, 50);

  // A raised dry platform with two loungers.
  g.rect(8, 63, 16, 70, (i, x, z) => {
    const edge = x === 8 || x === 15 || z === 63 || z === 69;
    g.floor[i] = edge ? DRY : 0.35;
    g.setTint(i, T.sand);
  });
  lounger(L, 11.9, 65.3, 0.35, Math.PI / 2, 'teal');
  lounger(L, 11.9, 67.1, 0.35, Math.PI / 2, 'coral');

  for (const [px, pz] of [[12, 46], [12, 55], [23, 45], [23, 65], [32, 56], [38, 56], [32, 64], [38, 64]]) {
    g.fill(px, pz, px + 2, pz + 2);
  }

  for (const x of [9, 15, 21, 27, 33, 39]) {
    for (const z of [44, 50, 56, 62, 68]) {
      if (x >= 16 && x < 30 && z >= 50 && z < 62) continue;
      if (g.isSolid(x, z)) continue;
      lamp(L, x + 0.5, z + 0.5, 3.38);
    }
  }
  for (const [lx, lz] of [[19.5, 53.5], [26.5, 53.5], [19.5, 58.5], [26.5, 58.5]]) lamp(L, lx, lz, 4.78, 1.6, 0.7, 1.15);

  L.buoys.push({ x: 6.04, y: 1.75, z: 52.5, rot: Math.PI / 2 });
  L.buoys.push({ x: 34.5, y: 1.75, z: 40.04, rot: 0 });
  L.floats.push({ x: 20.5, z: 58.5, color: 'pink' });
  L.floats.push({ x: 30.5, z: 67.5, color: 'mint' });

  L.ducks.push({ id: 'sunny', x: 24.6, z: 55.0, mode: 'float' });
  L.ducks.push({ id: 'corner', x: 43.3, z: 71.3, y: DRY, mode: 'rest', rot: 2.4 });
  L.ducks.push({ id: 'diver', x: 37.0, z: 46.5, y: DEEP, mode: 'sunk', rot: 0.6 });

  L.spawn = { x: 21.8, z: 56.6, yaw: -1.0 };
}

function buildAtrium(g, L) {
  const x0 = 98;
  const z0 = 31;
  const x1 = 144;
  const z1 = 79;
  g.carve(x0, z0, x1, z1, { floor: DRY, ceil: 10, zone: 3, tint: T.deck, calm: 1 });

  const deep = (i) => {
    g.floor[i] = DEEP;
    g.setTint(i, T.aqua);
  };
  g.rect(104, 37, 138, 73, deep);
  g.rect(118, 31, 125, 37, deep); // fountain bay reaches the north wall
  g.rect(118, 52, 125, 59, (i) => {
    g.floor[i] = DRY;
    g.setTint(i, T.sand);
  });
  for (let z = 52; z < 59; z++) {
    g.floor[g.i(104, z)] = -0.4;
    g.floor[g.i(105, z)] = -0.85;
    g.floor[g.i(106, z)] = -1.3;
  }

  const col = (x, z) => g.fill(x, z, x + 2, z + 2);
  for (const z of [33, 39, 45, 63, 69, 75]) col(100, z);
  for (const z of [33, 39, 45, 51, 57, 63, 69, 75]) col(140, z);
  for (const x of [106, 112, 130, 136]) col(x, 33);
  for (const x of [106, 112, 118, 124, 130, 136]) col(x, 75);

  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const sx = 107 + 8 * i;
      const sz = 40 + 8 * j;
      g.rect(sx, sz, sx + 4, sz + 4, (k) => {
        g.ceil[k] = 10.8;
      });
      L.skylights.push({ x: sx + 2, z: sz + 2, y: 10.76, w: 4, d: 4 });
    }
  }

  for (const x of [109.5, 115.5, 127.5, 133.5]) lounger(L, x, 75.6, DRY, Math.PI, x < 120 ? 'teal' : 'cream');
  lounger(L, 121.5, 56.4, DRY, Math.PI, 'coral');
  lounger(L, 101.4, 59.5, DRY, Math.PI / 2, 'cream');

  L.ladders.push({ x: 112.5, z: 73, rot: Math.PI });
  L.ladders.push({ x: 130.5, z: 37, rot: 0 });
  L.ladders.push({ x: 138, z: 45.5, rot: -Math.PI / 2 });

  L.buoys.push({ x: 98.04, y: 1.9, z: 40.5, rot: Math.PI / 2 });
  L.buoys.push({ x: 98.04, y: 1.9, z: 70.5, rot: Math.PI / 2 });
  L.buoys.push({ x: 121.5, y: 1.9, z: 78.96, rot: Math.PI });

  L.floats.push({ x: 112.5, z: 45.5, color: 'lemon' });
  L.floats.push({ x: 128.5, z: 63.5, color: 'pink' });
  L.floats.push({ x: 126.5, z: 41.5, color: 'mint' });

  L.fountain = { x: 121.5, y: 3.4, z: 31.0, hitZ: 33.7 };

  // A doorway full of light that hints at deeper rooms.
  g.carve(144, 54, 145, 57, { floor: DRY, ceil: 3.4, zone: 3, tint: T.deck });
  L.portal = { x: 145, z: 55.5, w: 3, h: 3.35 };
  lamp(L, 143.5, 55.5, 0, 0, 0, 1.6); // invisible: light spill from the doorway

  L.ducks.push({ id: 'island', x: 121.5, z: 56.6, y: DRY + 0.42, mode: 'rest', rot: Math.PI });
  L.ducks.push({ id: 'fountain', x: 122.7, z: 34.8, mode: 'float' });
  L.ducks.push({ id: 'professor', x: 142.7, z: 31.6, y: DRY, mode: 'rest', rot: 3.6 });
}

// ---------------------------------------------------------------------------
// Generated halls between the Shallows and the Atrium.

const NI = 6;
const NJ = 12;
const nodeId = (i, j) => j * NI + i;
const nodeIJ = (n) => [n % NI, Math.floor(n / NI)];
const nodeCell = (n) => {
  const [i, j] = nodeIJ(n);
  return [49 + 8 * i, 15 + 8 * j];
};

function gridNeighbors(n) {
  const [i, j] = nodeIJ(n);
  const out = [];
  if (i > 0) out.push(nodeId(i - 1, j));
  if (i < NI - 1) out.push(nodeId(i + 1, j));
  if (j > 0) out.push(nodeId(i, j - 1));
  if (j < NJ - 1) out.push(nodeId(i, j + 1));
  return out;
}

function chebyshev(a, b) {
  const [ai, aj] = nodeIJ(a);
  const [bi, bj] = nodeIJ(b);
  return Math.max(Math.abs(ai - bi), Math.abs(aj - bj));
}

function planHalls(seed) {
  const rng = mulberry32(seed);
  const count = NI * NJ;

  // Random spanning tree (Kruskal) over the node grid.
  const edges = [];
  for (let j = 0; j < NJ; j++) {
    for (let i = 0; i < NI; i++) {
      if (i < NI - 1) edges.push([nodeId(i, j), nodeId(i + 1, j)]);
      if (j < NJ - 1) edges.push([nodeId(i, j), nodeId(i, j + 1)]);
    }
  }
  shuffle(edges, rng);
  const parent = Array.from({ length: count }, (_, k) => k);
  const find = (k) => (parent[k] === k ? k : (parent[k] = find(parent[k])));
  const adj = Array.from({ length: count }, () => []);
  for (const [a, b] of edges) {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) {
      parent[ra] = rb;
      adj[a].push(b);
      adj[b].push(a);
    }
  }

  const treePath = (from, isGoal) => {
    const prev = new Map([[from, -1]]);
    const queue = [from];
    while (queue.length) {
      const n = queue.shift();
      if (isGoal(n)) {
        const path = [];
        for (let k = n; k !== -1; k = prev.get(k)) path.unshift(k);
        return path;
      }
      for (const m of adj[n]) {
        if (!prev.has(m)) {
          prev.set(m, n);
          queue.push(m);
        }
      }
    }
    return null;
  };

  const start = nodeId(0, 5);
  const end = nodeId(5, 5);
  const south = nodeId(0, 8);
  const main = treePath(start, (n) => n === end);
  if (!main || main.length < 12 || main.length > 17) return null;
  let turns = 0;
  for (let k = 2; k < main.length; k++) {
    if (main[k] - main[k - 1] !== main[k - 1] - main[k - 2]) turns++;
  }
  if (turns < 6) return null;
  const onMain = new Set(main);
  const link = treePath(south, (n) => onMain.has(n));
  if (!link || link.length > 6) return null;

  const carved = new Set([...main, ...link]);
  const candidates = [];
  for (const p of carved) {
    if (p === start || p === end || p === south) continue;
    for (const q of gridNeighbors(p)) if (!carved.has(q)) candidates.push([p, q]);
  }
  shuffle(candidates, rng);

  const rooms = [];
  const used = new Set();
  for (const [p, q] of candidates) {
    if (rooms.length >= 4) break;
    if (used.has(q)) continue;
    if (rooms.some((r) => chebyshev(r.q, q) < 2)) continue;
    rooms.push({ p, q });
    used.add(q);
  }
  if (rooms.length < 4) return null;

  // Two short dead ends for the liminal feeling of halls that go nowhere.
  const stubs = [];
  for (const [p, q] of candidates) {
    if (stubs.length >= 2) break;
    if (used.has(q)) continue;
    if (rooms.some((r) => chebyshev(r.q, q) < 2)) continue;
    stubs.push({ p, q });
    used.add(q);
  }

  return { main, link, rooms, stubs, rng };
}

function carveEdge(g, L, a, b, rng, forceStyle) {
  const [ax, az] = nodeCell(a);
  const [bx, bz] = nodeCell(b);
  const style = forceStyle ?? (rng() < 0.45 ? 'dry' : rng() < 0.65 ? 'flooded' : 'channel');
  const ceil = rng() < 0.22 ? 4.2 : 2.7;
  const tint = pick([T.white, T.cream, T.mint, T.white], rng);
  const floor = style === 'flooded' ? SHALLOW : DRY;
  if (az === bz) {
    const xa = Math.min(ax, bx);
    const xb = Math.max(ax, bx);
    g.carve(xa, az - 1, xb + 1, az + 2, { floor, ceil, zone: 2, tint });
    if (style === 'channel') g.rect(xa + 2, az, xb - 1, az + 1, (i) => (g.floor[i] = -0.55));
    lamp(L, (xa + xb) / 2 + 0.5, (az + 0.5), ceil - 0.02, 1.2, 0.5);
  } else {
    const za = Math.min(az, bz);
    const zb = Math.max(az, bz);
    g.carve(ax - 1, za, ax + 2, zb + 1, { floor, ceil, zone: 2, tint });
    if (style === 'channel') g.rect(ax, za + 2, ax + 1, zb - 1, (i) => (g.floor[i] = -0.55));
    lamp(L, ax + 0.5, (za + zb) / 2 + 0.5, ceil - 0.02, 0.5, 1.2);
  }
}

function carveNode(g, L, n) {
  const [cx, cz] = nodeCell(n);
  g.carve(cx - 1, cz - 1, cx + 2, cz + 2, { floor: DRY, ceil: 3.0, zone: 2, tint: T.white });
  lamp(L, cx + 0.5, cz + 0.5, 2.98, 0.9, 0.9);
}

function buildRoom(g, L, kind, p, q) {
  const [cx, cz] = nodeCell(q);
  const [px, pz] = nodeCell(p);
  // d points from the room toward the corridor it hangs off; s is perpendicular to it.
  const dx = Math.sign(px - cx);
  const dz = Math.sign(pz - cz);
  const sx = -dz;
  const sz = dx;
  const mx = cx + 0.5;
  const mz = cz + 0.5;
  const rotToward = Math.atan2(dx, dz);

  if (kind === 'lounge') {
    g.carve(cx - 4, cz - 4, cx + 5, cz + 5, { floor: DRY, ceil: 3.2, zone: 4, tint: T.blush });
    g.rect(cx - 1, cz - 1, cx + 2, cz + 2, (i) => {
      g.floor[i] = -0.5;
      g.setTint(i, T.aqua);
    });
    const bx = mx - dx * 3.0;
    const bz = mz - dz * 3.0;
    lounger(L, bx + sx * 1.4, bz + sz * 1.4, DRY, rotToward, 'coral');
    lounger(L, bx - sx * 1.4, bz - sz * 1.4, DRY, rotToward, 'teal');
    L.ducks.push({
      id: 'lounge',
      x: bx + sx * 1.4 + dx * 0.3,
      z: bz + sz * 1.4 + dz * 0.3,
      y: DRY + 0.42,
      mode: 'rest',
      rot: rotToward,
    });
    lamp(L, mx, mz, 3.18, 1.2, 1.2, 1.1);
    for (const [ox, oz] of [[-2.5, -2.5], [2.5, -2.5], [-2.5, 2.5], [2.5, 2.5]]) lamp(L, mx + ox, mz + oz, 3.18, 0.6, 0.6, 0.6);
  } else if (kind === 'littlepool') {
    g.carve(cx - 4, cz - 4, cx + 5, cz + 5, { floor: DRY, ceil: 3.6, zone: 5, tint: T.white });
    g.rect(cx - 3, cz - 3, cx + 4, cz + 4, (i) => {
      g.floor[i] = DEEP;
      g.setTint(i, T.aqua);
    });
    L.ducks.push({ id: 'littlepool', x: mx - dx * 1.2 + sx * 1.0, z: mz - dz * 1.2 + sz * 1.0, y: DEEP, mode: 'sunk', rot: 1.1 });
    // Ladder on the far side, pointing into the pool.
    L.ladders.push({ x: mx - dx * 3.5, z: mz - dz * 3.5, rot: rotToward });
    for (const [ox, oz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) lamp(L, mx + ox, mz + oz, 3.58, 0.9, 0.9);
    L.floats.push({ x: mx + sx * 1.5, z: mz + sz * 1.5, color: 'lemon' });
  } else if (kind === 'steam') {
    g.carve(cx - 4, cz - 4, cx + 5, cz + 5, { floor: SHALLOW, ceil: 2.6, zone: 6, tint: T.sand });
    g.rect(cx - 4, cz - 4, cx + 5, cz + 5, (i, x, z) => {
      if (x === cx - 4 || x === cx + 4 || z === cz - 4 || z === cz + 4) g.floor[i] = DRY;
    });
    L.steam.push({ x: mx, z: mz, r: 4 });
    L.ducks.push({ id: 'steam', x: mx - dx * 2.6 + sx * 2.6, z: mz - dz * 2.6 + sz * 2.6, mode: 'float' });
    lamp(L, mx, mz, 2.58, 1.0, 1.0, 1.2);
  }
}

function buildHalls(g, L) {
  let plan = null;
  for (let seed = 11; seed < 2000 && !plan; seed++) plan = planHalls(seed);
  if (!plan) throw new Error('Could not lay out the halls');
  const { main, link, rooms, stubs, rng } = plan;

  // Fixed links from the two hand-built rooms into the node grid.
  g.carve(44, 54, 49, 57, { floor: DRY, ceil: 2.7, zone: 2, tint: T.white });
  lamp(L, 46.5, 55.5, 2.68, 0.5, 1.2);
  g.carve(89, 54, 98, 57, { floor: DRY, ceil: 2.7, zone: 2, tint: T.white });
  lamp(L, 92.5, 55.5, 2.68, 0.5, 1.2);
  lamp(L, 96.0, 55.5, 2.68, 0.5, 1.2);
  g.carve(25, 72, 28, 80, { floor: SHALLOW, ceil: 2.7, zone: 2, tint: T.mint });
  g.carve(25, 78, 50, 81, { floor: SHALLOW, ceil: 2.7, zone: 2, tint: T.mint });
  for (let x = 28; x < 48; x += 5) lamp(L, x + 0.5, 79.5, 2.68, 1.2, 0.5);
  lamp(L, 26.5, 75.5, 2.68, 0.5, 1.2);

  for (let k = 0; k + 1 < main.length; k++) carveEdge(g, L, main[k], main[k + 1], rng);
  for (let k = 0; k + 1 < link.length; k++) carveEdge(g, L, link[k], link[k + 1], rng, 'flooded');

  // Branches: three rooms and a small alcove.
  const kinds = ['lounge', 'littlepool', 'steam', 'alcove'];
  rooms.forEach(({ p, q }, k) => {
    const kind = kinds[k];
    carveEdge(g, L, p, q, rng, kind === 'alcove' ? 'dry' : undefined);
    if (kind === 'alcove') {
      const [cx, cz] = nodeCell(q);
      g.carve(cx - 1, cz - 1, cx + 2, cz + 2, { floor: DRY, ceil: 2.3, zone: 7, tint: T.blush });
      lamp(L, cx + 0.5, cz + 0.5, 2.28, 0.6, 0.6, 0.7);
      L.ducks.push({ id: 'alcove', x: cx + 0.5, z: cz + 0.5, y: DRY, mode: 'rest', rot: rng() * 6.28 });
    } else {
      buildRoom(g, L, kind, p, q);
    }
  });

  for (const { p, q } of stubs) {
    const [ax, az] = nodeCell(p);
    const [bx, bz] = nodeCell(q);
    const mxs = Math.round((ax + bx) / 2);
    const mzs = Math.round((az + bz) / 2);
    if (az === bz) g.carve(Math.min(ax, mxs), az - 1, Math.max(ax, mxs) + 1, az + 2, { floor: DRY, ceil: 2.7, zone: 2, tint: T.white });
    else g.carve(ax - 1, Math.min(az, mzs), ax + 2, Math.max(az, mzs) + 1, { floor: DRY, ceil: 2.7, zone: 2, tint: T.white });
    lamp(L, mxs + 0.5, mzs + 0.5, 2.68, 0.6, 0.6, 0.5);
  }

  for (const n of new Set([...main, ...link, ...rooms.map((r) => r.p)])) carveNode(g, L, n);
}

export function buildLevel() {
  const g = new Grid(MAP_W, MAP_H);
  const L = {
    grid: g,
    lamps: [],
    skylights: [],
    loungers: [],
    ducks: [],
    ladders: [],
    buoys: [],
    floats: [],
    steam: [],
    fountain: null,
    portal: null,
    spawn: null,
  };
  buildShallows(g, L);
  buildAtrium(g, L);
  buildHalls(g, L);
  // Rooms carved after a hall may change the ceiling above a lamp; hang every panel from its ceiling.
  for (const l of L.lamps) if (l.w > 0) l.y = g.ceilAt(l.x, l.z) - 0.02;
  L.lamps = L.lamps.filter((l) => l.w === 0 || !g.isSolid(Math.floor(l.x), Math.floor(l.z)));
  return L;
}
