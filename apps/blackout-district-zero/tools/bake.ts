/**
 * Bakes static light for a level in layers that can be mixed later: lamps in colour, then sky, light bounced from the
 * first sun and from the second as three plain strengths. Weather and time of day only change the mix.
 * Direct sun is left to the renderer so moving things cast real shadows. Run with `npm run bake`.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { crc32, deflateSync } from 'node:zlib';
import { type V3, clamp01, dot, mad, norm } from '../src/core/math.ts';
import { Rng } from '../src/core/rng.ts';
import { MATERIAL_ALBEDO } from '../src/data/surfaces.ts';
import { type Face, type FaceLayout, layoutFaces } from '../src/levels/faces.ts';
import type { LampDef, LevelDef } from '../src/levels/types.ts';
import { litLevels } from '../src/levels/index.ts';
import { buildProps } from '../src/render/props.ts';
import { BULLET, CollisionWorld } from '../src/sim/collision.ts';

const VERSION = 8;
const RAYS = 72, PROP_RAYS = 28, PROBE_RAYS = 56, BOUNCES = 4;
const RANGE = 6;
const PROBE = { step: { x: 1, y: 1.4, z: 1 }, y0: 0.6, layers: 5 };
const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'baked');

/** Strength the sun is baked with. Conditions scale from here. */
const SUN = 2.7;
/** Three lamp colours, sky, first sun, second sun. */
const C = 6;

interface Scene { level: LevelDef; layout: FaceLayout; world: CollisionWorld; bare: CollisionWorld; albedo: Float32Array; suns: V3[] }

function scene(id: string): Scene {
  const level = litLevels().find((l) => l.id === id)!, layout = layoutFaces(level.boxes);
  // `world` includes stand-ins for props, for contact shadows. `bare` leaves them out, for lighting the props themselves.
  const world = new CollisionWorld(), bare = new CollisionWorld();
  level.boxes.forEach((b, i) => {
    if (!(b.flags & BULLET)) return;
    world.add({ ...b, tag: String(i) });
    if (b.visible) bare.add({ ...b, tag: String(i) });
  });
  for (const c of level.caps ?? []) for (const w of c.soft ? [world] : [world, bare]) w.add({ ...c, flags: BULLET, surface: 'concrete', tag: 'cap' });
  world.build(); bare.build();
  const albedo = new Float32Array(level.boxes.length * C);
  level.boxes.forEach((b, i) => { const a = MATERIAL_ALBEDO[b.mat], g = a[0] * 0.3 + a[1] * 0.55 + a[2] * 0.15; albedo.set([...a, g, g, g], i * C); });
  const back = (d: V3): V3 => ({ x: -d.x, y: -d.y, z: -d.z });
  return { level, layout, world, bare, albedo, suns: level.sun.power > 0 ? [level.sun.dir, ...(level.sun2 ? [level.sun2] : [])].map(back) : [] };
}

const grey = (c: readonly number[]): number => c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15;
/** Adds what the open sky sends from one direction to the three outdoor layers. */
function sky(s: Scene, d: V3, out: { [i: number]: number }, at: number, weight: number): void {
  const k = s.level.sky, w = weight * k.power;
  if (d.y < 0) { out[at + 3] += grey(k.ground) * w; return; }
  const t = Math.pow(d.y, 0.55); out[at + 3] += (grey(k.horizon) * (1 - t) + grey(k.zenith) * t) * w;
  s.suns.forEach((u, i) => { out[at + 4 + i] += Math.pow(Math.max(0, dot(d, u)), 6) * 0.9 * (1 - t * 0.5) * w; });
}

function lampAt(l: LampDef, w: CollisionWorld, p: V3, n: V3 | null, rng: Rng, samples: number): number {
  const dx = l.pos.x - p.x, dy = l.pos.y - p.y, dz = l.pos.z - p.z, d2 = dx * dx + dy * dy + dz * dz;
  if (d2 > 900 || (l.power / d2) < 0.0015) return 0;
  const d = Math.sqrt(d2), to = { x: dx / d, y: dy / d, z: dz / d };
  const cos = n ? dot(n, to) : 0.45;
  if (cos <= 0) return 0;
  let cone = 1;
  if (l.dir) {
    // Street lamps point down; their `dir` is only a marker, so use straight down unless a cookie beam is set.
    const axis = l.cookie ? l.dir : { x: 0, y: -1, z: 0 }, a = Math.acos(clamp01(-dot(axis, to)));
    cone = clamp01((l.cone! - a) / (l.cone! * 0.45));
    if (cone <= 0) return 0;
  }
  let seen = 0;
  for (let i = 0; i < samples; i++) {
    const q = { x: l.pos.x + rng.range(-1, 1) * l.radius, y: l.pos.y + rng.range(-0.3, 0.1) * l.radius, z: l.pos.z + rng.range(-1, 1) * l.radius };
    if (w.clear(p, q, BULLET)) seen++;
  }
  return ((l.power * cos * cone) / Math.max(d2, 0.15) / Math.PI) * (seen / samples);
}

const at = (f: Face, u: number, v: number, lift: number): V3 => ({
  x: f.c.x + f.u.x * u + f.v.x * v + f.n.x * lift, y: f.c.y + f.u.y * u + f.v.y * v + f.n.y * lift, z: f.c.z + f.u.z * u + f.v.z * v + f.n.z * lift,
});

function basis(n: V3): [V3, V3] {
  const a = Math.abs(n.y) > 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
  const t = norm({ x: a.y * n.z - a.z * n.y, y: a.z * n.x - a.x * n.z, z: a.x * n.y - a.y * n.x });
  return [t, { x: n.y * t.z - n.z * t.y, y: n.z * t.x - n.x * t.z, z: n.x * t.y - n.y * t.x }];
}

/** Lightmap texel under a ray hit, or -1. */
function texelOf(s: Scene, tag: string, p: V3, nx: number, ny: number, nz: number): number {
  const box = Number(tag);
  let best = -1, bd = 0.5;
  for (let side = 0; side < 6; side++) {
    const i = s.layout.byBox[box * 6 + side];
    if (!(i >= 0)) continue;
    const d = s.layout.faces[i].n.x * nx + s.layout.faces[i].n.y * ny + s.layout.faces[i].n.z * nz;
    if (d > bd) { bd = d; best = i; }
  }
  if (best < 0) return -1;
  const f = s.layout.faces[best], dx = p.x - f.c.x, dy = p.y - f.c.y, dz = p.z - f.c.z;
  const u = (dx * f.u.x + dy * f.u.y + dz * f.u.z) / f.hu, v = (dx * f.v.x + dy * f.v.y + dz * f.v.z) / f.hv;
  const i = Math.min(f.rw - 1, Math.max(0, Math.floor((u * 0.5 + 0.5) * f.rw))), j = Math.min(f.rh - 1, Math.max(0, Math.floor((v * 0.5 + 0.5) * f.rh)));
  return (f.ry + j) * s.layout.width + f.rx + i;
}

type Job = { id: string; part: number; parts: number; texels: number; probes: number; verts: number; buffers: Record<string, SharedArrayBuffer>; stage: 'direct' | 'things' };

function runJob(j: Job): void {
  const s = scene(j.id), { level, layout } = s, rng = new Rng(1000 + j.part);
  const direct = new Float32Array(j.buffers.direct), sun = new Float32Array(j.buffers.sun), hits = new Int32Array(j.buffers.hits), valid = new Uint8Array(j.buffers.valid);
  if (j.stage === 'direct') {
    const list = new Int32Array(j.buffers.list);
    for (let q = j.part; q < j.texels; q += j.parts) {
      const face = layout.faces[list[q * 3]], i = list[q * 3 + 1], k = list[q * 3 + 2], t = (face.ry + k) * layout.width + face.rx + i;
      const p = at(face, (((i + 0.5) / face.rw) * 2 - 1) * face.hu, (((k + 0.5) / face.rh) * 2 - 1) * face.hv, 0.02), n = face.n;
      if (s.bare.contains(p, BULLET)) { hits.fill(-2, q * RAYS, (q + 1) * RAYS); continue; }
      valid[t] = 1;
      const o = t * C;
      for (const l of level.lamps) { const e = lampAt(l, s.world, p, n, rng, 5); for (let c = 0; c < 3; c++) direct[o + c] += e * l.color[c]; }
      const [tx, bx] = basis(n), spin = rng.next();
      for (let m = 0; m < RAYS; m++) {
        // Cosine-weighted directions from a rotated golden-ratio spiral.
        const u = (m + rng.next()) / RAYS, a = ((m * 0.61803398875 + spin) % 1) * Math.PI * 2, rad = Math.sqrt(u), up = Math.sqrt(1 - u);
        const c = Math.cos(a) * rad, d = Math.sin(a) * rad;
        const dir = { x: tx.x * c + bx.x * d + n.x * up, y: tx.y * c + bx.y * d + n.y * up, z: tx.z * c + bx.z * d + n.z * up };
        const h = s.world.raycast(p, dir, 90, BULLET);
        if (!h) { sky(s, dir, direct, o, 1 / RAYS); hits[q * RAYS + m] = -1; }
        else hits[q * RAYS + m] = texelOf(s, h.box.tag!, mad(p, dir, h.t), h.nx, h.ny, h.nz);
      }
      s.suns.forEach((u, i) => { const cs = dot(n, u); if (cs > 0 && s.world.clear(p, mad(p, u, 90), BULLET)) sun[o + 4 + i] = (SUN * cs) / Math.PI; });
    }
    return;
  }
  // Things: probes and prop vertices look up the finished light.
  const lit = new Float32Array(j.buffers.lit), owner = new Int32Array(j.buffers.owner), probes = new Float32Array(j.buffers.probes), verts = new Float32Array(j.buffers.verts), geo = new Float32Array(j.buffers.geo);
  const gather = (w: CollisionWorld, p: V3, n: V3 | null, rays: number, out: number[]): void => {
    out.fill(0);
    const [tx, bx] = basis(n ?? { x: 0, y: 1, z: 0 });
    for (let m = 0; m < rays; m++) {
      let dir: V3;
      if (n) {
        const u = (m + rng.next()) / rays, a = m * 2.39996 + rng.next() * 0.5, rad = Math.sqrt(u), up = Math.sqrt(1 - u), c = Math.cos(a) * rad, d = Math.sin(a) * rad;
        dir = { x: tx.x * c + bx.x * d + n.x * up, y: tx.y * c + bx.y * d + n.y * up, z: tx.z * c + bx.z * d + n.z * up };
      } else { const y = 1 - (2 * (m + 0.5)) / rays, a = m * 2.39996, q = Math.sqrt(1 - y * y); dir = { x: Math.cos(a) * q, y, z: Math.sin(a) * q }; }
      const h = w.raycast(p, dir, 90, BULLET);
      if (!h) { sky(s, dir, out, 0, 1 / rays); continue; }
      const t = texelOf(s, h.box.tag!, mad(p, dir, h.t), h.nx, h.ny, h.nz);
      if (t >= 0) for (let c = 0; c < C; c++) out[c] += ((lit[t * C + c] + sun[t * C + c]) * s.albedo[owner[t] * C + c]) / rays;
    }
    for (const l of level.lamps) { const e = lampAt(l, w, p, n, rng, 3); for (let c = 0; c < 3; c++) out[c] += e * l.color[c]; }
  };
  const o = new Array<number>(C).fill(0), B = level.bounds, low = (level.floor ?? 0) + PROBE.y0, nx = Math.round(B.maxX - B.minX) + 1, nz = Math.round(B.maxZ - B.minZ) + 1;
  for (let q = j.part; q < j.probes; q += j.parts) {
    const x = q % nx, z = Math.floor(q / nx) % nz, y = Math.floor(q / (nx * nz));
    const p = { x: B.minX + x * PROBE.step.x, y: low + y * PROBE.step.y, z: B.minZ + z * PROBE.step.z };
    if (s.bare.contains(p, BULLET)) { probes[q * C] = -1; continue; }
    gather(s.bare, p, null, PROBE_RAYS, o);
    probes.set(o, q * C);
  }
  for (let q = j.part; q < j.verts; q += j.parts) {
    const n = { x: geo[q * 6 + 3], y: geo[q * 6 + 4], z: geo[q * 6 + 5] }, p = mad({ x: geo[q * 6], y: geo[q * 6 + 1], z: geo[q * 6 + 2] }, n, 0.03);
    if (level.floor === undefined) p.y = Math.max(p.y, 0.03);
    gather(s.bare, p, n, PROP_RAYS, o);
    verts.set(o, q * C);
  }
}

async function parallel(job: Omit<Job, 'part' | 'parts'>): Promise<void> {
  // Leave two threads free so the computer stays usable.
  const parts = Math.max(1, availableParallelism() - 2);
  await Promise.all(Array.from({ length: parts }, (_, part) => new Promise<void>((ok, fail) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { ...job, part, parts } });
    w.on('message', () => ok()); w.on('error', fail); w.on('exit', (c) => { if (c) fail(new Error(`bake worker exited with ${c}`)); });
  })));
}

const shared = (n: number): SharedArrayBuffer => new SharedArrayBuffer(n);
const encode = (v: number): number => Math.round(Math.sqrt(clamp01(v / RANGE)) * 255);

async function bake(id: string, ifStale: boolean): Promise<void> {
  const s = scene(id), { layout, level } = s;
  const props = [...buildProps(level.props)].map(([finish, g]) => ({ finish, pos: g.attributes.position.array as Float32Array, nor: g.attributes.normal.array as Float32Array, count: g.attributes.position.count }));
  const hash = createHash('sha1').update(JSON.stringify([VERSION, RAYS, level, props.map((q) => [q.finish, q.count, createHash('sha1').update(q.pos).digest('hex')])])).digest('hex');
  const metaPath = join(outDir, `${id}.json`);
  if (ifStale) try { if (JSON.parse(readFileSync(metaPath, 'utf8')).hash === hash) { console.log(`[bake] ${id} is up to date`); return; } } catch { /* not baked yet */ }
  const t0 = performance.now(), W = layout.width, H = layout.height, size = W * H;
  const texels = layout.faces.reduce((n, f) => n + f.rw * f.rh, 0), verts = props.reduce((n, q) => n + q.count, 0);
  const B = level.bounds, nx = Math.round(B.maxX - B.minX) + 1, nz = Math.round(B.maxZ - B.minZ) + 1, ny = level.probeLayers ?? PROBE.layers, probes = nx * nz * ny;
  console.log(`[bake] ${id}: ${layout.faces.length} faces, ${texels} texels in ${W}x${H}, ${probes} probes, ${verts} prop vertices`);
  const buffers = {
    direct: shared(size * C * 4), sun: shared(size * C * 4), hits: shared(texels * RAYS * 4), valid: shared(size), list: shared(texels * 12), lit: shared(size * C * 4),
    owner: shared(size * 4), probes: shared(probes * C * 4), verts: shared(verts * C * 4), geo: shared(verts * 24),
  };
  const list = new Int32Array(buffers.list), owner = new Int32Array(buffers.owner), geo = new Float32Array(buffers.geo);
  let q = 0;
  layout.faces.forEach((f, fi) => { for (let k = 0; k < f.rh; k++) for (let i = 0; i < f.rw; i++) { list.set([fi, i, k], q++ * 3); owner[(f.ry + k) * W + f.rx + i] = f.box; } });
  let v = 0;
  for (const g of props) for (let i = 0; i < g.count; i++) { geo.set([g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2], g.nor[i * 3], g.nor[i * 3 + 1], g.nor[i * 3 + 2]], v++ * 6); }

  const base = { id, texels, probes, verts, buffers };
  await parallel({ ...base, stage: 'direct' });
  // Bounces reuse the rays traced above, so each one is only a table lookup.
  const direct = new Float32Array(buffers.direct), sun = new Float32Array(buffers.sun), hits = new Int32Array(buffers.hits), valid = new Uint8Array(buffers.valid), lit = new Float32Array(buffers.lit);
  lit.set(direct);
  let prev = Float32Array.from(direct);
  for (let n = 0; n < BOUNCES; n++) {
    const next = Float32Array.from(direct);
    for (let e = 0; e < texels; e++) {
      const f = layout.faces[list[e * 3]], t = (f.ry + list[e * 3 + 2]) * W + f.rx + list[e * 3 + 1];
      if (!valid[t]) continue;
      for (let m = 0; m < RAYS; m++) {
        const h = hits[e * RAYS + m];
        if (h < 0) continue;
        const a = t * C, z = h * C, k = owner[h] * C;
        for (let c = 0; c < C; c++) next[a + c] += ((prev[z + c] + sun[z + c]) * s.albedo[k + c]) / RAYS;
      }
    }
    prev = next;
  }
  lit.set(prev);
  smooth(layout, lit, valid);
  await parallel({ ...base, stage: 'things' });

  const lamps = Buffer.alloc(size * 3), outdoor = Buffer.alloc(size * 3);
  for (let i = 0; i < size; i++) for (let c = 0; c < 3; c++) { lamps[i * 3 + c] = encode(lit[i * C + c]); outdoor[i * 3 + c] = encode(lit[i * C + 3 + c]); }
  const P = new Float32Array(buffers.probes), Vt = new Float32Array(buffers.verts);
  const bin = Buffer.alloc((probes + verts) * C);
  // 255 marks a probe inside a wall.
  for (let i = 0; i < probes * C; i++) bin[i] = P[Math.floor(i / C) * C] < 0 ? 255 : Math.min(254, encode(P[i]));
  for (let i = 0; i < verts * C; i++) bin[probes * C + i] = encode(Vt[i]);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, `${id}.png`), png(W, H, lamps)); writeFileSync(join(outDir, `${id}.sky.png`), png(W, H, outdoor));
  writeFileSync(join(outDir, `${id}.bin`), bin);
  writeFileSync(metaPath, JSON.stringify({ hash, range: RANGE, width: W, height: H, probes: { n: [nx, ny, nz], min: { x: B.minX, y: (level.floor ?? 0) + PROBE.y0, z: B.minZ }, step: PROBE.step }, props: props.map((g) => ({ finish: g.finish, count: g.count })) }));
  console.log(`[bake] ${id} finished in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}

/** Fills texels buried in walls from their neighbours, softens noise, and pads every rectangle. */
function smooth(layout: FaceLayout, lit: Float32Array, valid: Uint8Array): void {
  const W = layout.width;
  for (const f of layout.faces) {
    const { rw: w, rh: h } = f, src = new Float32Array(w * h * C), ok = new Uint8Array(w * h);
    for (let k = 0; k < h; k++) for (let i = 0; i < w; i++) { const t = (f.ry + k) * W + f.rx + i, o = k * w + i; ok[o] = valid[t]; for (let c = 0; c < C; c++) src[o * C + c] = lit[t * C + c]; }
    let missing = ok.reduce((n, x) => n + (x ? 0 : 1), 0);
    for (let guard = 0; missing > 0 && missing < w * h && guard < 400; guard++) {
      const was = Uint8Array.from(ok);
      for (let k = 0; k < h; k++) for (let i = 0; i < w; i++) {
        if (was[k * w + i]) continue;
        let n = 0; const a = new Array<number>(C).fill(0);
        for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = i + x, Y = k + y; if (X < 0 || Y < 0 || X >= w || Y >= h || !was[Y * w + X]) continue; n++; for (let c = 0; c < C; c++) a[c] += src[(Y * w + X) * C + c]; }
        if (n) { ok[k * w + i] = 1; missing--; for (let c = 0; c < C; c++) src[(k * w + i) * C + c] = a[c] / n; }
      }
    }
    for (let k = -1; k <= h; k++) for (let i = -1; i <= w; i++) {
      const ci = Math.min(w - 1, Math.max(0, i)), ck = Math.min(h - 1, Math.max(0, k)), t = (f.ry + k) * W + f.rx + i;
      let n = 0; const a = new Array<number>(C).fill(0);
      for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const X = ci + x, Y = ck + y; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const g = x || y ? 0.6 : 1; n += g; for (let c = 0; c < C; c++) a[c] += src[(Y * w + X) * C + c] * g; }
      for (let c = 0; c < C; c++) lit[t * C + c] = a[c] / n;
    }
  }
}

function png(w: number, h: number, rgb: Buffer): Buffer {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 1; // "Sub" filter: store differences to the left pixel.
    for (let i = 0; i < w * 3; i++) { const p = y * w * 3 + i; raw[y * (w * 3 + 1) + 1 + i] = (rgb[p] - (i >= 3 ? rgb[p - 3] : 0)) & 255; }
  }
  const chunk = (type: string, data: Buffer): Buffer => {
    const b = Buffer.concat([Buffer.from(type, 'latin1'), data]), o = Buffer.alloc(8 + b.length);
    o.writeUInt32BE(data.length, 0); b.copy(o, 4); o.writeUInt32BE(crc32(b), 4 + b.length);
    return o;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

if (isMainThread) for (const { id } of litLevels()) await bake(id, process.argv.includes('--if-stale'));
else { runJob(workerData as Job); parentPort!.postMessage('done'); }
