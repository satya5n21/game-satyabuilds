// The shape of the tube: a centreline through space with a frame at every point, built from the
// song. Calm sections drift, choruses loop the loop, builds run nearly straight through a module.
//
// The game itself only knows "distance along the tube", so none of this can affect timing. Each
// frame the world samples a stretch of this path relative to the ship and the shaders bend
// everything along it. No DOM and no three.js, so the tests can check the tube never hits itself.

const STEP = 2;
const BEFORE = 80;
const AFTER = 460;
const EASE = 40; // distance over which one curve blends into the next

// bend: 1 / radius of the curve. twist: how fast the curve's direction turns, which pushes a loop
// sideways into a coil so it clears itself.
const SHAPES = {
  open: { bend: 1 / 180, twist: 0.0034 },
  glass: { bend: 1 / 98, twist: 0.0017 },
  bridge: { bend: 1 / 108, twist: 0.0031 },
  module: { bend: 1 / 420, twist: 0 },
};

function trace(chart, seed, scale) {
  let a = seed * 7919 + 17;
  const rand = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
  const legs = chart.sections.map((s) => ({
    from: chart.dist(s.t0), ...SHAPES[s.style], turn: rand() * Math.PI * 2, hand: rand() < 0.5 ? -1 : 1,
  }));
  const n = Math.ceil((chart.distance + BEFORE + AFTER) / STEP) + 1;
  const pos = new Float64Array(n * 3);
  const quat = new Float64Array(n * 4);
  let [x, y, z, w] = [0, 0, 0, 1];
  let [px, py, pz] = [0, 0, 0];
  let cx = 0;
  let cy = 0;
  let k = 0;
  for (let i = 0; i < n; i++) {
    pos.set([px, py, pz], i * 3);
    quat.set([x, y, z, w], i * 4);
    const d = i * STEP - BEFORE;
    while (k + 1 < legs.length && legs[k + 1].from <= d) k++;
    const leg = legs[k];
    const angle = leg.turn + leg.hand * leg.twist * (d - leg.from);
    const f = 1 - Math.exp(-STEP / EASE);
    cx += (Math.cos(angle) * leg.bend * scale - cx) * f;
    cy += (Math.sin(angle) * leg.bend * scale - cy) * f;
    // Step along -z, turning towards (cx, cy) in the frame's own right and up.
    px += -2 * (x * z + w * y) * STEP;
    py += -2 * (y * z - w * x) * STEP;
    pz += -(1 - 2 * (x * x + y * y)) * STEP;
    const hx = (cy * STEP) / 2;
    const hy = (-cx * STEP) / 2;
    [x, y, z, w] = [x + w * hx - z * hy, y + w * hy + z * hx, z + x * hy - y * hx, w - x * hx - y * hy];
    const l = Math.hypot(x, y, z, w);
    x /= l; y /= l; z /= l; w /= l;
  }
  return { pos, quat, n };
}

/** Closest approach between parts of the tube that are not simply next to each other. */
export function clearance({ pos, n }, stop = 0) {
  const every = 5;
  let best = Infinity;
  for (let i = 0; i < n; i += every) {
    for (let j = i + Math.ceil(130 / STEP); j < n; j += every) {
      const r = (pos[i * 3] - pos[j * 3]) ** 2 + (pos[i * 3 + 1] - pos[j * 3 + 1]) ** 2 + (pos[i * 3 + 2] - pos[j * 3 + 2]) ** 2;
      if (r < best) {
        best = r;
        if (best < stop * stop) return Math.sqrt(best);
      }
    }
  }
  return Math.sqrt(best);
}

export const MIN_CLEARANCE = 44;

/** @param calm true for much gentler curves */
export function buildPath(chart, calm = false) {
  let best = null;
  let room = 0;
  for (let seed = 1; seed <= 80 && room < MIN_CLEARANCE; seed++) {
    const t = trace(chart, seed, calm ? 0.3 : 1);
    const c = clearance(t, room);
    if (c > room) [best, room] = [t, c];
  }
  const { pos, quat, n } = best;
  return {
    pos, quat, n, step: STEP, start: -BEFORE, end: (n - 1) * STEP - BEFORE, clearance: room,
    /** Position and orientation at distance d, written into p (length 3) and q (length 4). */
    at(d, p, q) {
      const f = Math.min(n - 1.001, Math.max(0, (d + BEFORE) / STEP));
      const i = Math.floor(f);
      const u = f - i;
      for (let c = 0; c < 3; c++) p[c] = pos[i * 3 + c] * (1 - u) + pos[i * 3 + 3 + c] * u;
      let l = 0;
      for (let c = 0; c < 4; c++) {
        q[c] = quat[i * 4 + c] * (1 - u) + quat[i * 4 + 4 + c] * u;
        l += q[c] * q[c];
      }
      l = Math.sqrt(l);
      for (let c = 0; c < 4; c++) q[c] /= l;
    },
  };
}
