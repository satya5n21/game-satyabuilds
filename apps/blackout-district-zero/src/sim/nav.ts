import { type V3, clamp } from '../core/math.ts';
import { type CollisionWorld, MOVE } from './collision.ts';

const CELL = 0.4;
const RADIUS = 0.3;
const STEP = 0.42;
const DIRS: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]];

export interface CoverSpot { node: number; pos: V3; /** Height of the obstacle: low cover can be fired over. */ low: boolean }

/** Walkable grid with several floors per cell, built from the collision world. */
export class NavGrid {
  readonly x: Float32Array; readonly y: Float32Array; readonly z: Float32Array;
  readonly count: number;
  readonly cover: CoverSpot[] = [];
  private readonly links: Int32Array;
  private readonly edge: Uint8Array;
  private readonly cellStart: Int32Array;
  private readonly reachFlag: Int32Array;
  private readonly nx: number; private readonly nz: number;
  private readonly minX: number; private readonly minZ: number;
  private readonly g: Float32Array; private readonly parent: Int32Array; private readonly mark: Int32Array; private readonly closed: Int32Array;
  private search = 1;
  /** Walking distance from a few far-apart nodes to every node. Two such distances bound the way between two nodes, stairs included. */
  private readonly marks: Float32Array[] = [];

  constructor(world: CollisionWorld, bounds: { minX: number; maxX: number; minZ: number; maxZ: number }, seed: V3, leaves: Parameters<CollisionWorld['add']>[0][] = []) {
    this.minX = bounds.minX; this.minZ = bounds.minZ;
    this.nx = Math.ceil((bounds.maxX - bounds.minX) / CELL);
    this.nz = Math.ceil((bounds.maxZ - bounds.minZ) / CELL);
    const cells = this.nx * this.nz;
    const X: number[] = [], Y: number[] = [], Z: number[] = [], start = new Int32Array(cells + 1);
    // Doors are ignored: agents open them.
    const doors = world.dynamic.splice(0); for (const l of leaves) world.add(l, true);
    for (let k = 0; k < this.nz; k++) for (let i = 0; i < this.nx; i++) {
      start[k * this.nx + i] = X.length;
      const cx = this.minX + (i + 0.5) * CELL, cz = this.minZ + (k + 0.5) * CELL;
      const tops = world.tops(cx, cz).map((t) => t.y).sort((a, b) => a - b);
      let last = -Infinity;
      for (const y of tops) {
        if (y - last < 0.05) continue;
        if (!world.fits(cx, cz, RADIUS, y + STEP, y + 1.75) || !world.fits(cx, cz, 0.02, y + 0.02, y + 0.4)) continue;
        X.push(cx); Y.push(y); Z.push(cz); last = y;
      }
    }
    start[cells] = X.length;
    const n = X.length;
    const x = Float32Array.from(X), y = Float32Array.from(Y), z = Float32Array.from(Z);
    const links = new Int32Array(n * 8).fill(-1);
    const nodeAt = (i: number, k: number, h: number): number => {
      if (i < 0 || k < 0 || i >= this.nx || k >= this.nz) return -1;
      const c = k * this.nx + i;
      for (let a = start[c]; a < start[c + 1]; a++) if (Math.abs(y[a] - h) <= STEP) return a;
      return -1;
    };
    for (let k = 0; k < this.nz; k++) for (let i = 0; i < this.nx; i++) {
      const c = k * this.nx + i;
      for (let a = start[c]; a < start[c + 1]; a++) {
        for (let d = 0; d < 4; d++) links[a * 8 + d] = nodeAt(i + DIRS[d][0], k + DIRS[d][1], y[a]);
        for (let d = 4; d < 8; d++) {
          const p = links[a * 8 + (d - 4)], q = links[a * 8 + ((d - 3) % 4)];
          if (p >= 0 && q >= 0) links[a * 8 + d] = nodeAt(i + DIRS[d][0], k + DIRS[d][1], y[a]);
        }
      }
    }
    this.x = x; this.y = y; this.z = z; this.count = n; this.links = links; this.cellStart = start;
    this.reachFlag = new Int32Array(n);
    // Keep only what can be reached from the seed point.
    const seen = new Uint8Array(n);
    this.g = new Float32Array(n); this.parent = new Int32Array(n); this.mark = new Int32Array(n); this.closed = new Int32Array(n);
    this.edge = new Uint8Array(n);
    let first = -1, bd = Infinity;
    for (let a = 0; a < n; a++) {
      const d = Math.hypot(x[a] - seed.x, y[a] - seed.y, z[a] - seed.z);
      if (d < bd) { bd = d; first = a; }
    }
    const stack = first >= 0 ? [first] : [];
    if (first >= 0) seen[first] = 1;
    while (stack.length) {
      const a = stack.pop()!;
      for (let d = 0; d < 8; d++) { const b = links[a * 8 + d]; if (b >= 0 && !seen[b]) { seen[b] = 1; stack.push(b); } }
    }
    for (let a = 0; a < n; a++) {
      this.reachFlag[a] = seen[a];
      let missing = 0;
      for (let d = 0; d < 8; d++) if (links[a * 8 + d] < 0) missing++;
      this.edge[a] = missing;
    }
    // Each landmark is the spot farthest on foot from all earlier ones.
    if (first >= 0) {
      const closest = new Float32Array(n).fill(Infinity); let from = first;
      for (let m = 0; m < 12; m++) {
        const d = this.flood(from); this.marks.push(d);
        let far = 0;
        for (let a = 0; a < n; a++) { if (!seen[a]) continue; if (d[a] < closest[a]) closest[a] = d[a]; if (closest[a] > far && closest[a] < Infinity) { far = closest[a]; from = a; } }
        if (far < 4) break;
      }
    }
    // Cover: a reachable node with a chest-high obstacle right beside it.
    for (let a = 0; a < n; a++) {
      if (!seen[a] || !this.edge[a]) continue;
      let any = false, low = true;
      for (let d = 0; d < 4; d++) {
        if (links[a * 8 + d] >= 0) continue;
        const px = x[a] + DIRS[d][0] * 0.55, pz = z[a] + DIRS[d][1] * 0.55;
        if (!world.fits(px, pz, 0.12, y[a] + 0.55, y[a] + 0.9)) {
          any = true;
          if (!world.fits(px, pz, 0.12, y[a] + 1.35, y[a] + 1.6)) low = false;
        }
      }
      if (any) this.cover.push({ node: a, pos: { x: x[a], y: y[a], z: z[a] }, low });
    }
    world.dynamic.splice(0, Infinity, ...doors);
  }

  reachable(node: number): boolean { return node >= 0 && this.reachFlag[node] === 1; }
  pos(node: number): V3 { return { x: this.x[node], y: this.y[node], z: this.z[node] }; }
  /** Walking distance from one node to all others. */
  private flood(from: number): Float32Array {
    // Steps cost 5 or 7 fifths of a cell, so nodes can wait in rings of equal distance instead of a sorted heap.
    const d = new Int32Array(this.count).fill(0x7fffffff), rings: number[][] = Array.from({ length: 8 }, () => []), L = this.links; d[from] = 0; rings[0].push(from);
    for (let k = 0, idle = 0; idle < 8; k++) {
      const ring = rings[k & 7]; if (!ring.length) { idle++; continue; } idle = 0;
      for (let q = 0; q < ring.length; q++) {
        const a = ring[q]; if (d[a] !== k) continue;
        for (let i = 0; i < 8; i++) { const b = L[a * 8 + i], c = k + (i < 4 ? 5 : 7); if (b >= 0 && c < d[b]) { d[b] = c; rings[c & 7].push(b); } }
      }
      ring.length = 0;
    }
    const out = new Float32Array(this.count); for (let a = 0; a < out.length; a++) out[a] = d[a] === 0x7fffffff ? Infinity : (d[a] * CELL) / 5; return out;
  }

  neighbours(node: number): number[] {
    const out: number[] = [];
    for (let d = 0; d < 8; d++) { const b = this.links[node * 8 + d]; if (b >= 0) out.push(b); }
    return out;
  }

  /** Closest reachable node to a point, searching outwards. */
  nearest(p: V3, maxRing = 8): number {
    const ci = clamp(Math.floor((p.x - this.minX) / CELL), 0, this.nx - 1);
    const ck = clamp(Math.floor((p.z - this.minZ) / CELL), 0, this.nz - 1);
    let best = -1, bd = Infinity;
    for (let r = 0; r <= maxRing; r++) {
      for (let k = ck - r; k <= ck + r; k++) for (let i = ci - r; i <= ci + r; i++) {
        if (Math.max(Math.abs(k - ck), Math.abs(i - ci)) !== r || i < 0 || k < 0 || i >= this.nx || k >= this.nz) continue;
        const c = k * this.nx + i;
        for (let a = this.cellStart[c]; a < this.cellStart[c + 1]; a++) {
          if (!this.reachFlag[a]) continue;
          const d = Math.hypot(this.x[a] - p.x, (this.y[a] - p.y) * 2.5, this.z[a] - p.z);
          if (d < bd) { bd = d; best = a; }
        }
      }
      if (best >= 0 && bd < (r + 0.5) * CELL) break;
    }
    return best;
  }

  /** Reachable nodes within a radius, thinned by `stride`. */
  within(p: V3, radius: number, stride = 1): number[] {
    const out: number[] = [];
    const a0 = clamp(Math.floor((p.x - radius - this.minX) / CELL), 0, this.nx - 1), a1 = clamp(Math.floor((p.x + radius - this.minX) / CELL), 0, this.nx - 1);
    const b0 = clamp(Math.floor((p.z - radius - this.minZ) / CELL), 0, this.nz - 1), b1 = clamp(Math.floor((p.z + radius - this.minZ) / CELL), 0, this.nz - 1);
    for (let k = b0; k <= b1; k += stride) for (let i = a0; i <= a1; i += stride) {
      const c = k * this.nx + i;
      for (let a = this.cellStart[c]; a < this.cellStart[c + 1]; a++) {
        if (this.reachFlag[a] && Math.hypot(this.x[a] - p.x, this.z[a] - p.z) <= radius) out.push(a);
      }
    }
    return out;
  }

  /** A* over the grid. `penalty` adds cost per node, for example to stay out of sight. */
  path(from: V3, to: V3, penalty?: (node: number) => number, limit = 200000): V3[] | null {
    const s = this.nearest(from), e = this.nearest(to);
    if (s < 0 || e < 0) return null;
    const id = ++this.search;
    const ex = this.x[e], ez = this.z[e], marks = this.marks, goal = marks.map((m) => m[e]);
    // Slightly greedy: hugging walls costs extra, which the estimate knows nothing about.
    const h = (a: number): number => {
      const dx = Math.abs(this.x[a] - ex), dz = Math.abs(this.z[a] - ez);
      let best = Math.max(dx, dz) + 0.414 * Math.min(dx, dz);
      for (let m = 0; m < goal.length; m++) { const q = Math.abs(marks[m][a] - goal[m]); if (q > best) best = q; }
      return best * 1.12;
    };
    const heap: number[] = [s], key: number[] = [h(s)];
    this.g[s] = 0; this.parent[s] = -1; this.mark[s] = id;
    let expanded = 0;
    while (heap.length) {
      const a = popHeap(heap, key);
      if (this.closed[a] === id) continue;
      this.closed[a] = id;
      if (a === e) return this.trace(e, to);
      if (++expanded > limit) return null;
      for (let d = 0; d < 8; d++) {
        const b = this.links[a * 8 + d];
        if (b < 0 || this.closed[b] === id) continue;
        let cost = this.g[a] + (d < 4 ? CELL : CELL * 1.414) * (1 + this.edge[b] * 0.07);
        if (penalty) cost += penalty(b);
        if (this.mark[b] !== id || cost < this.g[b]) {
          this.mark[b] = id; this.g[b] = cost; this.parent[b] = a;
          pushHeap(heap, key, b, cost + h(b));
        }
      }
    }
    return null;
  }

  private trace(end: number, to: V3): V3[] {
    const nodes: number[] = [];
    for (let a = end; a >= 0; a = this.parent[a]) nodes.push(a);
    nodes.reverse();
    // String pulling: skip nodes that can be reached in a straight walk.
    const out: V3[] = [];
    let i = 0;
    while (i < nodes.length - 1) {
      let j = Math.min(nodes.length - 1, i + 24);
      while (j > i + 1 && !this.straight(nodes[i], nodes[j])) j--;
      out.push(this.pos(nodes[j]));
      i = j;
    }
    if (!out.length) out.push(this.pos(end));
    const last = out[out.length - 1];
    if (Math.hypot(last.x - to.x, last.z - to.z) < CELL * 0.75 && Math.abs(last.y - to.y) < STEP) { last.x = to.x; last.z = to.z; }
    return out;
  }

  /** Whether an agent can walk in a line between two nodes. */
  straight(a: number, b: number): boolean {
    const dx = this.x[b] - this.x[a], dz = this.z[b] - this.z[a];
    const n = Math.ceil(Math.hypot(dx, dz) / (CELL * 0.45));
    let y = this.y[a];
    for (let i = 1; i <= n; i++) {
      const px = this.x[a] + (dx * i) / n, pz = this.z[a] + (dz * i) / n;
      const c = Math.floor((pz - this.minZ) / CELL) * this.nx + Math.floor((px - this.minX) / CELL);
      let found = -1;
      for (let q = this.cellStart[c]; q < this.cellStart[c + 1]; q++) if (Math.abs(this.y[q] - y) <= STEP) found = q;
      if (found < 0 || (this.edge[found] > 3 && i < n)) return false;
      y = this.y[found];
    }
    return Math.abs(y - this.y[b]) < 0.1;
  }
}

/** Reused by level checks: is there standing room at a point? */
export const standable = (world: CollisionWorld, p: V3): boolean =>
  world.fits(p.x, p.z, RADIUS, p.y + STEP, p.y + 1.75) && !world.contains({ x: p.x, y: p.y + 0.5, z: p.z }, MOVE);

function pushHeap(heap: number[], key: number[], v: number, k: number): void {
  let i = heap.length;
  heap.push(v); key.push(k);
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (key[p] <= k) break;
    heap[i] = heap[p]; key[i] = key[p]; i = p;
  }
  heap[i] = v; key[i] = k;
}

function popHeap(heap: number[], key: number[]): number {
  const top = heap[0], v = heap.pop()!, k = key.pop()!;
  const n = heap.length;
  if (n) {
    let i = 0;
    for (;;) {
      let c = i * 2 + 1;
      if (c >= n) break;
      if (c + 1 < n && key[c + 1] < key[c]) c++;
      if (key[c] >= k) break;
      heap[i] = heap[c]; key[i] = key[c]; i = c;
    }
    heap[i] = v; key[i] = k;
  }
  return top;
}
