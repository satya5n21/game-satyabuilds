import type { V3 } from '../core/math.ts';
import type { BoxDef } from './types.ts';

/** One visible side of a box, with its place in the lightmap. */
export interface Face {
  box: number;
  /** 0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z. */
  side: number;
  c: V3; u: V3; v: V3; n: V3;
  hu: number; hv: number;
  /** Lightmap rectangle in texels, without its one-texel border. */
  rx: number; ry: number; rw: number; rh: number;
}
export interface FaceLayout { faces: Face[]; width: number; height: number; byBox: Int32Array }

const WIDTH = 1024;

/**
 * Lists every visible box face and packs them into one lightmap. The bake tool and the renderer both call
 * this, so it must stay deterministic.
 */
export function layoutFaces(boxes: BoxDef[]): FaceLayout {
  const faces: Face[] = [];
  boxes.forEach((b, i) => {
    if (!b.visible) return;
    const cs = Math.cos(b.yaw), sn = Math.sin(b.yaw);
    const X = { x: cs, y: 0, z: -sn }, Y = { x: 0, y: 1, z: 0 }, Z = { x: sn, y: 0, z: cs };
    const neg = (a: V3): V3 => ({ x: -a.x, y: -a.y, z: -a.z });
    const sides: [V3, V3, V3, number, number, number][] = [
      [X, neg(Z), Y, b.hx, b.hz, b.hy], [neg(X), Z, Y, b.hx, b.hz, b.hy], [Y, X, neg(Z), b.hy, b.hx, b.hz],
      [neg(Y), X, Z, b.hy, b.hx, b.hz], [Z, X, Y, b.hz, b.hx, b.hy], [neg(Z), neg(X), Y, b.hz, b.hx, b.hy],
    ];
    sides.forEach(([n, u, v, off, hu, hv], side) => {
      if (b.skip & (1 << side)) return;
      const c = { x: b.x + n.x * off, y: b.y + n.y * off, z: b.z + n.z * off };
      const face: Face = { box: i, side, c, u, v, n, hu, hv, rx: 0, ry: 0, rw: Math.max(2, Math.ceil(hu * 2 * b.texels)), rh: Math.max(2, Math.ceil(hv * 2 * b.texels)) };
      if (!buried(face, boxes, i)) faces.push(face);
    });
  });

  const order = faces.map((_, i) => i).sort((a, b) => faces[b].rh - faces[a].rh || faces[b].rw - faces[a].rw || a - b);
  let x = 0, y = 0, row = 0;
  for (const i of order) {
    const f = faces[i], w = f.rw + 2, h = f.rh + 2;
    if (x + w > WIDTH) { x = 0; y += row; row = 0; }
    f.rx = x + 1; f.ry = y + 1;
    x += w; row = Math.max(row, h);
  }
  const height = Math.ceil((y + row) / 4) * 4;
  const byBox = new Int32Array(boxes.length * 6).fill(-1);
  faces.forEach((f, i) => { byBox[f.box * 6 + f.side] = i; });
  return { faces, width: WIDTH, height, byBox };
}

/** True when the whole face touches the inside of other solid boxes and can never be seen. */
function buried(f: Face, boxes: BoxDef[], self: number): boolean {
  const r = Math.hypot(f.hu, f.hv);
  const near = boxes.filter((b, i) => i !== self && b.visible && b.flags !== 0
    && Math.abs(b.x - f.c.x) < b.hx + b.hz + r && Math.abs(b.z - f.c.z) < b.hx + b.hz + r && Math.abs(b.y - f.c.y) < b.hy + f.hv + 0.1 + (f.n.y ? 0 : 0));
  if (!near.length) return false;
  const S = [-0.98, -0.5, 0, 0.5, 0.98];
  for (const a of S) for (const b of S) {
    const p = {
      x: f.c.x + f.u.x * f.hu * a + f.v.x * f.hv * b + f.n.x * 0.012, y: f.c.y + f.u.y * f.hu * a + f.v.y * f.hv * b + f.n.y * 0.012,
      z: f.c.z + f.u.z * f.hu * a + f.v.z * f.hv * b + f.n.z * 0.012,
    };
    if (!near.some((q) => inside(q, p))) return false;
  }
  return true;
}

function inside(b: BoxDef, p: V3): boolean {
  if (Math.abs(p.y - b.y) > b.hy) return false;
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = p.x - b.x, dz = p.z - b.z;
  return Math.abs(c * dx - s * dz) <= b.hx && Math.abs(s * dx + c * dz) <= b.hz;
}
