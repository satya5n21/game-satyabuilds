import { type V3, clamp } from '../core/math.ts';
import type { SurfaceId } from '../data/surfaces.ts';

/** What a box blocks. */
export const MOVE = 1;
export const SIGHT = 2;
export const BULLET = 4;

export interface Box {
  id: number;
  x: number; y: number; z: number;
  hx: number; hy: number; hz: number;
  /** Cosine and sine of the yaw. */
  c: number; s: number;
  flags: number;
  surface: SurfaceId;
  /** Glass panes and similar: destroyed by the first bullet. */
  breakable?: boolean;
  /** Free-form link back to the level (door id, pane id). */
  tag?: string;
  stamp: number;
}

export interface RayHit { t: number; tExit: number; box: Box; nx: number; ny: number; nz: number }

export interface Body { pos: V3; vel: V3; radius: number; height: number; grounded: boolean; surface: SurfaceId }

const CELL = 4;

/** Static world made of upright boxes with any yaw, plus a short list of moving ones (doors, glass). */
export class CollisionWorld {
  readonly boxes: Box[] = [];
  readonly dynamic: Box[] = [];
  private cells: Box[][] = [];
  private minX = 0; private minZ = 0; private nx = 1; private nz = 1;
  private stamp = 1;
  private nextId = 1;
  // Scratch results of the last box test.
  private tIn = 0; private tOut = 0; private axis = 0; private sign = 0;

  add(def: { x: number; y: number; z: number; hx: number; hy: number; hz: number; yaw?: number; flags: number; surface: SurfaceId; breakable?: boolean; tag?: string }, dynamic = false): Box {
    const yaw = def.yaw ?? 0;
    const box: Box = {
      id: this.nextId++, x: def.x, y: def.y, z: def.z, hx: def.hx, hy: def.hy, hz: def.hz,
      c: Math.cos(yaw), s: Math.sin(yaw), flags: def.flags, surface: def.surface, breakable: def.breakable, tag: def.tag, stamp: 0,
    };
    (dynamic ? this.dynamic : this.boxes).push(box);
    return box;
  }

  build(): void {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const b of this.boxes) {
      const [ex, ez] = extent(b);
      x0 = Math.min(x0, b.x - ex); x1 = Math.max(x1, b.x + ex);
      z0 = Math.min(z0, b.z - ez); z1 = Math.max(z1, b.z + ez);
    }
    if (!Number.isFinite(x0)) { x0 = z0 = 0; x1 = z1 = 1; }
    this.minX = x0; this.minZ = z0;
    this.nx = Math.max(1, Math.ceil((x1 - x0) / CELL + 1e-6));
    this.nz = Math.max(1, Math.ceil((z1 - z0) / CELL + 1e-6));
    this.cells = Array.from({ length: this.nx * this.nz }, () => []);
    for (const b of this.boxes) {
      const [ex, ez] = extent(b);
      const ax = this.cx(b.x - ex), bx = this.cx(b.x + ex), az = this.cz(b.z - ez), bz = this.cz(b.z + ez);
      for (let k = az; k <= bz; k++) for (let i = ax; i <= bx; i++) this.cells[k * this.nx + i].push(b);
    }
  }

  private cx(x: number): number { return clamp(Math.floor((x - this.minX) / CELL), 0, this.nx - 1); }
  private cz(z: number): number { return clamp(Math.floor((z - this.minZ) / CELL), 0, this.nz - 1); }

  private hitBox(b: Box, o: V3, d: V3, max: number): boolean {
    const px = o.x - b.x, py = o.y - b.y, pz = o.z - b.z;
    const ox = b.c * px - b.s * pz, oz = b.s * px + b.c * pz;
    const dx = b.c * d.x - b.s * d.z, dz = b.s * d.x + b.c * d.z;
    let t0 = -Infinity, t1 = max, axis = 0, sign = 0;
    // X
    if (Math.abs(dx) < 1e-9) { if (Math.abs(ox) > b.hx) return false; } else {
      const inv = 1 / dx; let a = (-b.hx - ox) * inv, e = (b.hx - ox) * inv, s = -1;
      if (a > e) { const q = a; a = e; e = q; s = 1; }
      if (a > t0) { t0 = a; axis = 0; sign = s; }
      if (e < t1) t1 = e;
      if (t0 > t1) return false;
    }
    // Y
    if (Math.abs(d.y) < 1e-9) { if (Math.abs(py) > b.hy) return false; } else {
      const inv = 1 / d.y; let a = (-b.hy - py) * inv, e = (b.hy - py) * inv, s = -1;
      if (a > e) { const q = a; a = e; e = q; s = 1; }
      if (a > t0) { t0 = a; axis = 1; sign = s; }
      if (e < t1) t1 = e;
      if (t0 > t1) return false;
    }
    // Z
    if (Math.abs(dz) < 1e-9) { if (Math.abs(oz) > b.hz) return false; } else {
      const inv = 1 / dz; let a = (-b.hz - oz) * inv, e = (b.hz - oz) * inv, s = -1;
      if (a > e) { const q = a; a = e; e = q; s = 1; }
      if (a > t0) { t0 = a; axis = 2; sign = s; }
      if (e < t1) t1 = e;
      if (t0 > t1) return false;
    }
    if (t1 < 0) return false;
    this.tIn = t0; this.tOut = t1; this.axis = axis; this.sign = sign;
    return true;
  }

  /** Nearest box along a unit direction. Boxes that contain the origin are ignored. */
  raycast(o: V3, d: V3, max: number, mask: number, skip?: Box): RayHit | null {
    let best = max, hit: Box | null = null, axis = 0, sign = 0;
    const test = (b: Box): void => {
      if (!(b.flags & mask) || b === skip) return;
      if (this.hitBox(b, o, d, best) && this.tIn >= 0 && this.tIn < best) {
        best = this.tIn; hit = b; axis = this.axis; sign = this.sign;
      }
    };
    for (const b of this.dynamic) test(b);
    this.walk(o, d, max, (cell, tCell) => {
      if (tCell > best) return true;
      for (const b of cell) { if (b.stamp !== this.stamp) { b.stamp = this.stamp; test(b); } }
      return false;
    });
    if (!hit) return null;
    const b = hit as Box;
    this.hitBox(b, o, d, Infinity);
    const n = axis === 1 ? { x: 0, y: sign, z: 0 }
      : axis === 0 ? { x: b.c * sign, y: 0, z: -b.s * sign } : { x: b.s * sign, y: 0, z: b.c * sign };
    return { t: best, tExit: this.tOut, box: b, nx: n.x, ny: n.y, nz: n.z };
  }

  /** True when nothing with `mask` lies between two points. */
  clear(a: V3, b: V3, mask: number): boolean {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const l = Math.hypot(dx, dy, dz);
    if (l < 1e-5) return true;
    const d = { x: dx / l, y: dy / l, z: dz / l };
    for (const box of this.dynamic) if (box.flags & mask && this.hitBox(box, a, d, l)) return false;
    let blocked = false;
    this.walk(a, d, l, (cell) => {
      for (const box of cell) {
        if (box.stamp === this.stamp || !(box.flags & mask)) continue;
        box.stamp = this.stamp;
        if (this.hitBox(box, a, d, l)) { blocked = true; return true; }
      }
      return false;
    });
    return !blocked;
  }

  /** Number of separate boxes with `mask` between two points, up to `limit`. Used to muffle sound. */
  countBetween(a: V3, b: V3, mask: number, limit = 6): number {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const l = Math.hypot(dx, dy, dz);
    if (l < 1e-5) return 0;
    const d = { x: dx / l, y: dy / l, z: dz / l };
    let n = 0;
    for (const box of this.dynamic) if (box.flags & mask && this.hitBox(box, a, d, l)) n++;
    this.walk(a, d, l, (cell) => {
      for (const box of cell) {
        if (box.stamp === this.stamp || !(box.flags & mask)) continue;
        box.stamp = this.stamp;
        if (this.hitBox(box, a, d, l) && ++n >= limit) return true;
      }
      return false;
    });
    return Math.min(n, limit);
  }

  /** Visits grid cells along a ray in order. The callback returns true to stop. */
  private walk(o: V3, d: V3, max: number, visit: (cell: Box[], tEnter: number) => boolean): void {
    this.stamp++;
    const x0 = this.minX, z0 = this.minZ, x1 = x0 + this.nx * CELL, z1 = z0 + this.nz * CELL;
    let t = 0, tEnd = max;
    // Clip the ray to the grid.
    for (const [p, q, a, b] of [[o.x, d.x, x0, x1], [o.z, d.z, z0, z1]]) {
      if (Math.abs(q) < 1e-9) { if (p < a || p > b) return; } else {
        let ta = (a - p) / q, tb = (b - p) / q;
        if (ta > tb) { const w = ta; ta = tb; tb = w; }
        t = Math.max(t, ta); tEnd = Math.min(tEnd, tb);
      }
    }
    if (t > tEnd) return;
    let i = this.cx(o.x + d.x * t), k = this.cz(o.z + d.z * t);
    const si = d.x > 0 ? 1 : -1, sk = d.z > 0 ? 1 : -1;
    const dti = Math.abs(d.x) < 1e-9 ? Infinity : CELL / Math.abs(d.x);
    const dtk = Math.abs(d.z) < 1e-9 ? Infinity : CELL / Math.abs(d.z);
    let ti = Math.abs(d.x) < 1e-9 ? Infinity : (x0 + (i + (si > 0 ? 1 : 0)) * CELL - o.x) / d.x;
    let tk = Math.abs(d.z) < 1e-9 ? Infinity : (z0 + (k + (sk > 0 ? 1 : 0)) * CELL - o.z) / d.z;
    for (;;) {
      if (visit(this.cells[k * this.nx + i], t)) return;
      if (ti < tk) { t = ti; ti += dti; i += si; } else { t = tk; tk += dtk; k += sk; }
      if (t > tEnd || i < 0 || k < 0 || i >= this.nx || k >= this.nz) return;
    }
  }

  private near(x: number, z: number, r: number, visit: (b: Box) => void): void {
    this.stamp++;
    for (const b of this.dynamic) visit(b);
    const ax = this.cx(x - r), bx = this.cx(x + r), az = this.cz(z - r), bz = this.cz(z + r);
    for (let k = az; k <= bz; k++) for (let i = ax; i <= bx; i++) {
      for (const b of this.cells[k * this.nx + i]) { if (b.stamp !== this.stamp) { b.stamp = this.stamp; visit(b); } }
    }
  }

  /** Pushes a circle out of every box that overlaps the height range. Returns whether it touched anything. */
  resolve(p: V3, r: number, yMin: number, yMax: number): boolean {
    let touched = false;
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      this.near(p.x, p.z, r, (b) => {
        if (!(b.flags & MOVE) || b.y + b.hy <= yMin || b.y - b.hy >= yMax) return;
        const dx = p.x - b.x, dz = p.z - b.z;
        const lx = b.c * dx - b.s * dz, lz = b.s * dx + b.c * dz;
        const qx = clamp(lx, -b.hx, b.hx), qz = clamp(lz, -b.hz, b.hz);
        let ox = lx - qx, oz = lz - qz;
        const d2 = ox * ox + oz * oz;
        if (d2 >= r * r) return;
        if (d2 > 1e-10) {
          const l = Math.sqrt(d2), k = (r - l) / l;
          ox *= k; oz *= k;
        } else {
          // Centre is inside: leave through the nearest side.
          const ex = b.hx - Math.abs(lx), ez = b.hz - Math.abs(lz);
          if (ex < ez) { ox = (lx < 0 ? -1 : 1) * (ex + r); oz = 0; } else { ox = 0; oz = (lz < 0 ? -1 : 1) * (ez + r); }
        }
        p.x += b.c * ox + b.s * oz;
        p.z += -b.s * ox + b.c * oz;
        moved = touched = true;
      });
      if (!moved) break;
    }
    return touched;
  }

  private overlaps(b: Box, x: number, z: number, r: number): boolean {
    const dx = x - b.x, dz = z - b.z;
    const lx = b.c * dx - b.s * dz, lz = b.s * dx + b.c * dz;
    const ox = Math.max(0, Math.abs(lx) - b.hx), oz = Math.max(0, Math.abs(lz) - b.hz);
    return ox * ox + oz * oz < r * r;
  }

  /** Highest walkable top at or below `maxY` under a circle. */
  ground(x: number, z: number, r: number, maxY: number): { y: number; surface: SurfaceId } | null {
    let y = -Infinity, surface: SurfaceId = 'concrete';
    this.near(x, z, r, (b) => {
      const top = b.y + b.hy;
      if (b.flags & MOVE && top <= maxY && top > y && this.overlaps(b, x, z, r)) { y = top; surface = b.surface; }
    });
    return y === -Infinity ? null : { y, surface };
  }

  /** Lowest underside at or above `minY` over a circle. */
  ceiling(x: number, z: number, r: number, minY: number): number {
    let y = Infinity;
    this.near(x, z, r, (b) => {
      const under = b.y - b.hy;
      if (b.flags & MOVE && under >= minY && under < y && this.overlaps(b, x, z, r)) y = under;
    });
    return y;
  }

  /** Whether an upright cylinder fits here. */
  fits(x: number, z: number, r: number, yMin: number, yMax: number): boolean {
    let free = true;
    this.near(x, z, r, (b) => {
      if (free && b.flags & MOVE && b.y + b.hy > yMin && b.y - b.hy < yMax && this.overlaps(b, x, z, r)) free = false;
    });
    return free;
  }

  /** Tops of all boxes under a point, for building the navigation grid. */
  tops(x: number, z: number): { y: number; surface: SurfaceId }[] {
    const out: { y: number; surface: SurfaceId }[] = [];
    this.near(x, z, 0.01, (b) => {
      if (b.flags & MOVE && this.overlaps(b, x, z, 0.02)) out.push({ y: b.y + b.hy, surface: b.surface });
    });
    return out;
  }

  contains(p: V3, mask: number): boolean {
    let inside = false;
    this.near(p.x, p.z, 0.001, (b) => {
      if (b.flags & mask && Math.abs(p.y - b.y) < b.hy && this.overlaps(b, p.x, p.z, 1e-4)) inside = true;
    });
    return inside;
  }

  /** Moves an upright body with step-up, step-down and gravity. Returns landing speed when it lands. */
  moveBody(body: Body, dt: number, gravity: number, stepUp: number): number {
    const p = body.pos;
    const dx = body.vel.x * dt, dz = body.vel.z * dt;
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (body.radius * 0.5)));
    for (let i = 0; i < n; i++) {
      p.x += dx / n; p.z += dz / n;
      this.resolve(p, body.radius, p.y + stepUp, p.y + body.height);
      if (body.grounded) this.follow(body, stepUp);
    }
    body.vel.y -= gravity * dt;
    const before = p.y;
    let y = p.y + body.vel.y * dt, landed = 0;
    if (body.vel.y > 0) {
      const roof = this.ceiling(p.x, p.z, body.radius * 0.8, before + body.height - 0.05);
      if (y + body.height > roof) { y = roof - body.height; body.vel.y = 0; }
      body.grounded = false;
    } else {
      const g = this.ground(p.x, p.z, body.radius * 0.7, before + (body.grounded ? stepUp : 0.25));
      const snap = body.grounded ? stepUp : 0;
      if (g && y <= g.y + snap) {
        if (!body.grounded) landed = -body.vel.y;
        y = g.y; body.vel.y = 0; body.grounded = true; body.surface = g.surface;
      } else body.grounded = false;
    }
    p.y = y;
    return landed;
  }

  private follow(body: Body, stepUp: number): void {
    const g = this.ground(body.pos.x, body.pos.z, body.radius * 0.7, body.pos.y + stepUp);
    if (g && g.y > body.pos.y) body.pos.y = g.y;
  }
}

function extent(b: Box): [number, number] {
  const c = Math.abs(b.c), s = Math.abs(b.s);
  return [c * b.hx + s * b.hz, s * b.hx + c * b.hz];
}
