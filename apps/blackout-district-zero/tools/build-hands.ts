/**
 * Turns assets-raw/smg_fps_animations.glb into the first-person Vesk-9 with gloved arms: public/assets/hands.json, hands.bin and h-*.webp.
 * The real maker's names and badges are painted out, because every name in the game is invented. `node tools/build-hands.ts`.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp, { type Sharp } from 'sharp';
import { openGlb } from './glb.ts';

const ROOT = join(import.meta.dirname, '..'), OUT = join(ROOT, 'public/assets'), g = openGlb(join(ROOT, 'assets-raw/smg_fps_animations.glb')), J = g.json;
const blobs: Buffer[] = []; let at = 0;
const put = (a: Int16Array | Uint16Array | Int8Array | Uint8Array | Float32Array): number => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = Buffer.alloc((4 - (b.length % 4)) % 4), here = at; blobs.push(b, pad); at += b.length + pad.length; return here; };

// ---- Bones ----
const joints: number[] = J.skins[0].joints, order = new Map(joints.map((n, i) => [n, i]));
const parents = joints.map((n) => { const p = J.nodes.findIndex((q: { children?: number[] }) => q.children?.includes(n)); return order.get(p) ?? -1; });
const rest = joints.map((n) => ({ t: J.nodes[n].translation ?? [0, 0, 0], r: J.nodes[n].rotation ?? [0, 0, 0, 1] }));
const bones = joints.map((n, i) => ({ name: (J.nodes[n].name as string).replace(/_0?\d+$/, ''), parent: parents[i], t: rest[i].t, r: rest[i].r }));
bones.forEach((b, i) => { if (b.parent >= i) throw new Error('A bone comes before its parent'); });

// ---- Meshes: arms, gun with bolt, trigger and magazine, and the barrel. The second magazine in the file is never seen. ----
const PARTS = [['Object_9', 'arms'], ['Object_93', 'gun'], ['Object_94', 'barrel']] as const;
const meshes = PARTS.map(([node, name]) => {
  const p = J.meshes[J.nodes.find((n: { name: string }) => n.name === node).mesh].primitives[0], pos = g.read(p.attributes.POSITION), nor = g.read(p.attributes.NORMAL), uv = g.read(p.attributes.TEXCOORD_0), jo = g.read(p.attributes.JOINTS_0), we = g.read(p.attributes.WEIGHTS_0), idx = g.read(p.indices), n = pos.length / 3;
  // The gun's images are marked as turned, which in this file means upside down: the magazine's coordinates only fit its picture that way.
  const half = Math.abs((J.materials[p.material].pbrMetallicRoughness.baseColorTexture.extensions?.KHR_texture_transform?.rotation ?? 0) - Math.PI) < 0.01;
  const min = [0, 1, 2].map((c) => pos.reduce((a, v, i) => (i % 3 === c ? Math.min(a, v) : a), 9)), max = [0, 1, 2].map((c) => pos.reduce((a, v, i) => (i % 3 === c ? Math.max(a, v) : a), -9));
  const q = new Uint16Array(n * 4), N = new Int8Array(n * 4), W = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) { q[i * 4 + c] = Math.round(((pos[i * 3 + c] - min[c]) / (max[c] - min[c])) * 65535); N[i * 4 + c] = Math.round(nor[i * 3 + c] * 127); }
    // Four shares in whole steps that still add up to one.
    const sum = we[i * 4] + we[i * 4 + 1] + we[i * 4 + 2] + we[i * 4 + 3], s = [0, 1, 2, 3].map((c) => Math.round((we[i * 4 + c] / sum) * 255)), big = s.indexOf(Math.max(...s)); s[big] += 255 - (s[0] + s[1] + s[2] + s[3]); W.set(s, i * 4);
  }
  console.log(name, idx.length / 3, 'triangles,', n, 'points, box', min.map((v) => v.toFixed(3)).join(), 'to', max.map((v) => v.toFixed(3)).join());
  return { name, min, max, vertices: n, indices: idx.length, pos: put(q), nor: put(N), uv: put(new Float32Array(uv.map((v, i) => (i % 2 ? (half ? v : 1 - v) : v)))), joints: put(new Uint8Array(jo)), weights: put(W), idx: put(new Uint16Array(idx)) };
});

// ---- Clips, resampled to even steps. Bones that never leave their resting place are left out. ----
const CLIPS: Record<string, [name: string, fps: number]> = { KDW_DPose_Idle: ['idle', 20], KDW_Draw: ['draw', 60], KDW_Ispect: ['inspect', 30], KDW_Reload_fast: ['reload', 40], KDW_Reload_full: ['reloadEmpty', 40], KDW_Run: ['run', 40], KDW_Shot: ['shot', 60] };
const clips = J.animations.flatMap((a: { name: string; channels: { sampler: number; target: { node: number; path: string } }[]; samplers: { input: number; output: number }[] }) => {
  const def = CLIPS[a.name.split('|')[1]]; if (!def) return [];
  const [name, fps] = def, dur = Math.max(...a.samplers.map((s) => J.accessors[s.input].max[0])), frames = Math.ceil(dur * fps) + 1, tracks: { bone: number; path: 't' | 'r'; frames: number; at: number }[] = [];
  for (const c of a.channels) {
    const path = c.target.path === 'translation' ? 't' : c.target.path === 'rotation' ? 'r' : null, bone = order.get(c.target.node); if (!path || bone === undefined) continue;
    const T = g.read(a.samplers[c.sampler].input), V = g.read(a.samplers[c.sampler].output), w = path === 't' ? 3 : 4, still = rest[bone][path], out: number[] = []; let k = 0, moves = false, differs = false;
    for (let f = 0; f < frames; f++) {
      const t = Math.min(dur, f / fps); while (k < T.length - 2 && T[k + 1] < t) k++;
      const u = T.length > 1 ? Math.min(1, Math.max(0, (t - T[k]) / Math.max(1e-6, T[k + 1] - T[k]))) : 0, A = V.slice(k * w, k * w + w), B = T.length > 1 ? V.slice(k * w + w, k * w + w * 2) : A, s = path === 'r' && A.reduce((q, v, i) => q + v * B[i], 0) < 0 ? -1 : 1;
      let v = A.map((q, i) => q * (1 - u) + B[i] * s * u); if (path === 'r') { const l = Math.hypot(...v); v = v.map((q) => q / l); }
      const first = out.slice(0, w); if (f && v.some((q, i) => Math.abs(q - first[i]) > 2e-4)) moves = true; if (v.some((q, i) => Math.abs(q - still[i]) > 2e-4)) differs = true;
      out.push(...v);
    }
    if (!moves && !differs) continue;
    // Turns as signed shares of 1, places in units of 1/16000 m.
    tracks.push({ bone, path, frames: moves ? frames : 1, at: put(new Int16Array((moves ? out : out.slice(0, w)).map((v) => Math.round(v * (path === 't' ? 16000 : 32767))))) });
  }
  console.log(name.padEnd(12), dur.toFixed(2), 's,', tracks.length, 'tracks'); return [{ name, dur, fps, frames, tracks }];
});
const inverse = put(new Float32Array(g.read(J.skins[0].inverseBindMatrices)));
writeFileSync(join(OUT, 'hands.bin'), Buffer.concat(blobs)); writeFileSync(join(OUT, 'hands.json'), JSON.stringify({ bones, inverse, meshes, clips }));
console.log('hands.bin', (at / 1e6).toFixed(2), 'MB');

// ---- Images ----
type Box = [x0: number, y0: number, x1: number, y1: number];
/** Names, badges and serial numbers, in points of the 4096 images. Each box is filled from the plain surface at its left and right edge. */
const MARKS: Record<string, Box[]> = { gun: [[600, 1565, 780, 1620], [128, 1855, 308, 2078], [1772, 1905, 1952, 2128], [820, 2155, 1150, 2270], [1076, 3305, 1485, 3455], [3212, 3165, 3290, 3915]], barrel: [[2592, 2880, 2768, 3600]] };
async function clean(i: number, marks: Box[]): Promise<{ data: Buffer; size: number }> {
  const { data, info } = await sharp(g.image(i)).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true }), S = info.width;
  for (const [x0, y0, x1, y1] of marks) for (let y = y0; y < y1; y++) for (let c = 0; c < 3; c++) {
    const edge = (x: number): number => { let s = 0; for (let k = -2; k <= 2; k++) s += data[((y + k) * S + x) * 3 + c]; return s / 5; }, a = edge(x0), b = edge(x1);
    for (let x = x0 + 1; x < x1; x++) data[(y * S + x) * 3 + c] = a + ((b - a) * (x - x0)) / (x1 - x0);
  }
  return { data, size: S };
}
for (const [name, first, size, gain, sat] of [['arms', 0, 2048, 1.25, 0.6], ['gun', 3, 2048, 0.9, 0.7], ['barrel', 6, 1024, 0.9, 0.7]] as const) {
  const [d, m, n] = await Promise.all([0, 1, 2].map((k) => clean(first + k, MARKS[name] ?? []))), small = (q: { data: Buffer; size: number }): Sharp => sharp(q.data, { raw: { width: q.size, height: q.size, channels: 3 } }).resize(size, size);
  await small(d).modulate({ saturation: sat }).linear(gain, 0).webp({ quality: 84 }).toFile(join(OUT, `h-${name}.webp`)); await small(n).webp({ quality: 88 }).toFile(join(OUT, `h-${name}.n.webp`));
  // Roughness in green and metal in blue, as in the source.
  await small(m).resize(size / 2, size / 2).webp({ quality: 84 }).toFile(join(OUT, `h-${name}.rm.webp`));
}
