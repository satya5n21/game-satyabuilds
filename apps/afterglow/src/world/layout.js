// Where everything is. The route runs from the outpost toward -Z, into the setting sun.
import { Vector3 } from 'three';
import { mulberry32, range } from '../core/rng.js';

export const PLACES = {
  outpost: new Vector3(0, 420, 0),
  arch: new Vector3(900, 380, -1500),
  observatory: new Vector3(300, 520, -2600),
  gardens: new Vector3(-600, 450, -3600),
  storm: new Vector3(-200, 360, -5200),
  shelter: new Vector3(-420, 330, -5050),
  reveal: new Vector3(110, 560, -6230),   // the opening in the reveal deck
  beacon: new Vector3(400, 600, -7000),
};

export const STORM_RADIUS = 950;

// The reveal deck: a cloud layer trailing out of the storm, with one opening to descend through. Below it
// and beyond its north edge, the Thousand Isles.
export const DECK = { x: 150, z: -6300, ax: 820, az: 450, y: 478, hole: { x: 110, z: -6230, r: 230 } };
export const FIELD = { x: 250, z: -7050, ax: 1700, az: 1150, yMin: 110, yMax: 375, count: 360 };

const v = (x, y, z) => new Vector3(x, y, z);

// Streams: tubes of fast air that carry the glider along the route.
export const STREAMS = [
  { id: 'first', speed: 17, radius: 46, points: [v(0, 412, -170), v(140, 400, -520), v(430, 390, -880), v(720, 384, -1220), v(870, 388, -1420)] },
  { id: 'observatory', speed: 15, radius: 52, points: [v(320, 560, -2760), v(60, 525, -3080), v(-330, 488, -3380), v(-540, 466, -3530)] },
  { id: 'gale', speed: 24, radius: 70, points: [v(-660, 470, -3760), v(-560, 445, -4100), v(-420, 415, -4420), v(-320, 392, -4700)] },
  { id: 'storm', speed: 21, radius: 62, points: [v(-320, 388, -4720), v(-400, 356, -4960), v(-260, 336, -5210), v(-60, 352, -5460), v(30, 450, -5760), v(80, 572, -6080)] },
  { id: 'beacon', speed: 17, radius: 55, points: [v(120, 405, -6380), v(250, 440, -6720), v(330, 530, -6880), v(380, 600, -6940)] },
];

// Thermals: rising columns. Strength is lift in m/s at the core.
export const THERMALS = [
  { x: 120, z: 150, radius: 120, strength: 7.0, base: 150, top: 640 },
  { x: 990, z: -1660, radius: 140, strength: 8.0, base: 140, top: 760 },
  { x: 470, z: -2330, radius: 140, strength: 8.0, base: 150, top: 720 },
  { x: -780, z: -3820, radius: 130, strength: 7.5, base: 140, top: 680 },
  { x: -480, z: -5050, radius: 110, strength: 7.0, base: 140, top: 520 },
  { x: 660, z: -7180, radius: 130, strength: 8.0, base: 150, top: 720 },
];

// Downdrafts inside the storm: falling shafts of rain air.
export const DOWNDRAFTS = [
  { x: -150, z: -4880, radius: 95, strength: 7 },
  { x: -520, z: -5300, radius: 110, strength: 8 },
  { x: 120, z: -5150, radius: 85, strength: 7 },
  { x: -330, z: -5600, radius: 100, strength: 8.5 },
  { x: 40, z: -5560, radius: 70, strength: 6 },
];

// Keep clouds off the stream paths, so following a stream never means flying blind.
function nearStream(x, z, margin) {
  for (const s of STREAMS) {
    for (let i = 0; i < s.points.length - 1; i++) {
      const a = s.points[i], b = s.points[i + 1];
      const abx = b.x - a.x, abz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz)));
      if (Math.hypot(a.x + abx * t - x, a.z + abz * t - z) < margin + s.radius) return true;
    }
  }
  return false;
}

function inDeck(x, z, margin = 0) {
  return ((x - DECK.x) / (DECK.ax + margin)) ** 2 + ((z - DECK.z) / (DECK.az + margin)) ** 2 < 1;
}

function nearPlace(x, z, margin) {
  for (const p of Object.values(PLACES)) {
    if (Math.hypot(p.x - x, p.z - z) < margin) return true;
  }
  return false;
}

/** Cloud clusters for CloudPuffs. */
export function cloudClusters(seed = 11) {
  const rand = mulberry32(seed);
  const clusters = [];

  // Fair-weather cumulus scattered over the whole flight, kept off the landmarks and the storm.
  let tries = 0;
  while (clusters.length < 70 && tries++ < 2000) {
    const x = range(rand, -4200, 4200);
    const z = range(rand, 2600, -9800);
    if (nearPlace(x, z, 420)) continue;
    if (Math.hypot(x - PLACES.storm.x, z - PLACES.storm.z) < STORM_RADIUS + 300) continue;
    const big = rand() < 0.25;
    const rx = big ? range(rand, 260, 420) : range(rand, 110, 240);
    if (nearStream(x, z, rx * 1.1)) continue;
    if (inDeck(x, z, rx + 150)) continue;
    const rz = rx * range(rand, 0.7, 1.3);
    const ry = rx * range(rand, 0.55, 0.85);
    clusters.push({
      kind: 'cumulus', x, z, y: range(rand, 150, 520), rx, ry, rz,
      count: Math.round((rx * ry) / 1700) + 8,
    });
  }

  // A few long low banks just above the sea, for depth near the horizon.
  for (let i = 0; i < 10; i++) {
    const x = range(rand, -5000, 5000);
    const z = range(rand, 3000, -11000);
    if (nearPlace(x, z, 500)) continue;
    const rx = range(rand, 600, 1100);
    clusters.push({ kind: 'bank', x, z, y: range(rand, 60, 110), rx, ry: range(rand, 50, 90), rz: rx * 0.35, count: 26, puffSize: 0.55 });
  }

  // The storm: a ring of tall towers around the archipelago with a dark heavy core.
  const s = PLACES.storm;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + range(rand, -0.2, 0.2);
    const r = STORM_RADIUS * range(rand, 0.75, 1.05);
    const rx = range(rand, 280, 420);
    const tx = s.x + Math.cos(a) * r, tz = s.z + Math.sin(a) * r;
    // Leave gaps in the wall where the streams carry the glider in and out.
    if (nearStream(tx, tz, rx * 1.2 + 60)) continue;
    clusters.push({
      kind: 'storm', x: s.x + Math.cos(a) * r, z: s.z + Math.sin(a) * r, y: 60,
      rx, rz: rx * range(rand, 0.8, 1.2), ry: range(rand, 900, 1300), count: 80, puffSize: 0.9,
    });
  }
  return clusters;
}

// Islands scattered along the route between the landmarks: many small, a few big (scale contrast), kept off
// the wind streams, the landmarks, the storm and the reveal deck, which bring their own.
export function routeIslands(seed = 23) {
  const rand = mulberry32(seed);
  const path = [PLACES.outpost, PLACES.arch, PLACES.observatory, PLACES.gardens, PLACES.storm, PLACES.reveal, PLACES.beacon];
  const out = [];
  const clearOfStreams = (x, y, z, r) => STREAMS.every((s) => s.points.every((p, i) => {
    const q = s.points[Math.min(i + 1, s.points.length - 1)];
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      const px = p.x + (q.x - p.x) * t, py = p.y + (q.y - p.y) * t, pz = p.z + (q.z - p.z) * t;
      if (Math.hypot(px - x, pz - z) < r * 1.2 + s.radius + 60 && py < y + r * 0.6 + 50 && py > y - r * 3.5 - 50) return false;
    }
    return true;
  }));
  let tries = 0;
  while (out.length < 64 && tries++ < 4000) {
    const seg = Math.floor(rand() * (path.length - 1));
    const a = path[seg], b = path[seg + 1];
    const t = rand();
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
    const side = (rand() < 0.5 ? -1 : 1) * range(rand, 160, 1500);
    const x = a.x + dx * t + (-dz / len) * side;
    const z = a.z + dz * t + (dx / len) * side;
    const big = rand();
    const radius = 7 + 64 * Math.pow(big, 2.6);
    const y = range(rand, 200, 640) - radius * 0.5;
    if (nearPlace(x, z, 260 + radius)) continue;
    if (Math.hypot(x - PLACES.storm.x, z - PLACES.storm.z) < STORM_RADIUS + 150) continue;
    if (inDeck(x, z, 200) || ((x - FIELD.x) / FIELD.ax) ** 2 + ((z - FIELD.z) / FIELD.az) ** 2 < 1.1) continue;
    if (!clearOfStreams(x, y, z, radius)) continue;
    if (out.some((o) => Math.hypot(o.position.x - x, o.position.z - z) < o.radius + radius + 70)) continue;
    const kind = radius < 13 ? 'rock' : rand() < 0.3 ? 'pillar' : 'plateau';
    out.push({
      radius, seed: 1000 + out.length, kind, position: new Vector3(x, y, z), rotation: rand() * 6.28,
      grass: kind === 'rock' ? 0.5 : 1,
      forest: radius > 11 ? { pines: Math.round(radius * radius / 70), bushes: Math.round(radius / 3) } : null,
    });
  }
  return out;
}
