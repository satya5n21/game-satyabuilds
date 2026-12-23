import { type V3, rightOf } from '../core/math.ts';
import { MATERIAL_SURFACE, type MaterialId, type SurfaceId } from '../data/surfaces.ts';
import { BULLET, MOVE, SIGHT } from '../sim/collision.ts';
import type { BoxDef, DoorDef, LampDef, PaneDef, PropDef, PropKind } from './types.ts';

export const SOLID = MOVE | SIGHT | BULLET;
/** Face bits for `skip`. */
export const FACE = { px: 1, nx: 2, py: 4, ny: 8, pz: 16, nz: 32 } as const;

export interface BoxOptions { yaw?: number; flags?: number; surface?: SurfaceId; visible?: boolean; skip?: number; texels?: number }

export interface Opening {
  /** Distance of the centre from the wall's start. */
  at: number; w: number; y0: number; y1: number;
  glass?: boolean;
  frame?: MaterialId;
  door?: { mat: 'wood' | 'steel'; swing?: number; open?: boolean };
}

/** Small helper language for authoring levels in code. Sizes are full sizes in metres and `y` is the base. */
export class LevelBuilder {
  readonly boxes: BoxDef[] = [];
  readonly props: PropDef[] = [];
  readonly lamps: LampDef[] = [];
  readonly doors: DoorDef[] = [];
  readonly panes: PaneDef[] = [];
  private seed = 1;

  box(x: number, y: number, z: number, w: number, h: number, d: number, mat: MaterialId, o: BoxOptions = {}): void {
    if (w <= 0.001 || h <= 0.001 || d <= 0.001) return;
    this.boxes.push({
      x, y: y + h / 2, z, hx: w / 2, hy: h / 2, hz: d / 2, yaw: o.yaw ?? 0, mat, surface: o.surface ?? MATERIAL_SURFACE[mat],
      flags: o.flags ?? SOLID, visible: o.visible ?? true, skip: (o.skip ?? 0) | (y <= 0.001 ? FACE.ny : 0), texels: o.texels ?? 4,
    });
  }

  /** Box given by its corners on the ground plan. */
  span(x0: number, x1: number, z0: number, z1: number, y: number, h: number, mat: MaterialId, o: BoxOptions = {}): void {
    this.box((x0 + x1) / 2, y, (z0 + z1) / 2, x1 - x0, h, z1 - z0, mat, o);
  }

  collider(x: number, y: number, z: number, w: number, h: number, d: number, surface: SurfaceId, yaw = 0, flags = SOLID): void {
    this.box(x, y, z, w, h, d, 'steel', { yaw, surface, flags, visible: false });
  }

  /** Wall between two points with doorways and windows cut out of it. */
  wall(x1: number, z1: number, x2: number, z2: number, y: number, h: number, t: number, mat: MaterialId, openings: Opening[] = [], o: BoxOptions = {}): void {
    const dx = x2 - x1, dz = z2 - z1, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, yaw = Math.atan2(-dz, dx);
    const piece = (a: number, b: number, y0: number, y1: number, m = mat, thick = t, extra: BoxOptions = {}): void => {
      if (b - a < 0.005 || y1 - y0 < 0.005) return;
      const m0 = (a + b) / 2;
      this.box(x1 + ux * m0, y + y0, z1 + uz * m0, b - a, y1 - y0, thick, m, { ...o, yaw, ...extra });
    };
    let at = 0;
    for (const p of [...openings].sort((a, b) => a.at - b.at)) {
      const a = p.at - p.w / 2, b = p.at + p.w / 2;
      piece(at, a, 0, h);
      piece(a, b, 0, p.y0);
      piece(a, b, p.y1, h);
      at = b;
      if (p.frame) {
        const f = 0.07, deco: BoxOptions = { flags: 0 };
        piece(a, a + f, p.y0, p.y1, p.frame, t + 0.06, deco);
        piece(b - f, b, p.y0, p.y1, p.frame, t + 0.06, deco);
        piece(a + f, b - f, p.y1 - f, p.y1, p.frame, t + 0.06, deco);
        if (p.y0 > 0) piece(a - 0.05, b + 0.05, p.y0 - 0.02, p.y0 + 0.05, p.frame, t + 0.16, deco);
      }
      if (p.glass) {
        const m = (a + b) / 2, half = p.w / 2 / 2;
        // Two panes with a mullion, so they break separately.
        piece(m - 0.025, m + 0.025, p.y0, p.y1, p.frame ?? 'steelDark', 0.06, { flags: 0 });
        for (const s of [-1, 1]) {
          const c = m + s * half;
          this.panes.push({ id: `p${this.panes.length}`, x: x1 + ux * c, y: y + (p.y0 + p.y1) / 2, z: z1 + uz * c, hx: half - 0.04, hy: (p.y1 - p.y0) / 2 - 0.05, yaw });
        }
      }
      if (p.door) {
        const f = p.frame ? 0.07 : 0;
        this.doors.push({
          id: `d${this.doors.length}`, hinge: { x: x1 + ux * (a + f), y: y + p.y0, z: z1 + uz * (a + f) }, width: p.w - f * 2, height: p.y1 - p.y0 - f,
          yaw, swing: p.door.swing ?? 1.65, mat: p.door.mat, open: p.door.open ?? false,
        });
      }
    }
    piece(at, L, 0, h);
  }

  /** Straight flight of steps climbing along a direction (yaw 0 climbs towards -Z). */
  stairs(x: number, z: number, y0: number, y1: number, width: number, run: number, yaw: number, mat: MaterialId): void {
    const n = Math.ceil((y1 - y0) / 0.185), rise = (y1 - y0) / n;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    for (let i = 0; i < n; i++) {
      const c = (i + 0.5) * run, top = y0 + rise * (i + 1), base = Math.max(y0 - 0.02, top - 0.42);
      this.box(x + fx * c, base, z + fz * c, width, top - base, run, mat, { yaw, texels: 3 });
    }
  }

  lamp(pos: V3, color: [number, number, number], power: number, o: Partial<LampDef> = {}): void {
    this.lamps.push({ pos, color, power, radius: 0.12, ...o });
  }

  /** Places a prop and the boxes that stand in for it in the simulation. */
  prop(kind: PropKind, x: number, z: number, yaw = 0, o: { y?: number; size?: number; text?: string; solid?: boolean } = {}): void {
    const y = o.y ?? 0, size = o.size;
    this.props.push({ kind, x, y, z, yaw, seed: this.seed++, size, text: o.text });
    if (o.solid === false) return;
    const f = { x: -Math.sin(yaw), z: -Math.cos(yaw) }, r = rightOf(yaw);
    // `s` is sideways and `a` is ahead, in the prop's own frame.
    const part = (s: number, py: number, a: number, w: number, h: number, d: number, surface: SurfaceId, flags = SOLID): void =>
      this.collider(x + r.x * s + f.x * a, y + py, z + r.z * s + f.z * a, w, h, d, surface, yaw, flags);
    switch (kind) {
      case 'car':
        part(0, 0.18, 1.35, 1.72, 0.74, 1.45, 'steel'); part(0, 0.2, -0.75, 1.72, 0.76, 2.7, 'sheet'); part(0, 0.96, -0.45, 1.42, 0.5, 1.9, 'sheet', MOVE | BULLET);
        break;
      case 'van': part(0, 0.25, 1.9, 1.95, 0.9, 1.1, 'steel'); part(0, 0.25, -0.45, 2, 2, 3.6, 'sheet'); break;
      case 'barrier': part(0, 0, 0, 0.62, 0.22, 2.6, 'concrete'); part(0, 0.22, 0, 0.3, 0.68, 2.6, 'concrete'); break;
      case 'barrel': part(0, 0, 0, 0.52, 0.88, 0.52, 'sheet'); break;
      case 'lamp': part(0, 0, 0, 0.18, 4.8, 0.18, 'steel'); break;
      case 'floodlight': part(0, 0, 0, 0.9, 1, 0.9, 'sheet'); break;
      case 'pallet': part(0, 0, 0, 1.2, 0.14, 1, 'wood'); break;
      case 'sandbags': part(0, 0, 0, size ?? 2.4, 0.98, 0.55, 'dirt'); break;
      case 'crate': { const s = size ?? 1; part(0, 0, 0, s, s, s, 'wood'); break; }
      case 'shelf':
        part(0, 0, 0, 0.9, 0.14, 2.7, 'steel');
        for (const h of [0.95, 1.95, 2.95]) part(0, h, 0, 0.9, 0.08, 2.7, 'steel');
        part(0, 0.14, 0.1, 0.72, 0.62, 2, 'wood'); part(0, 1.03, -0.35, 0.7, 0.55, 1.5, 'wood');
        break;
      case 'table': part(0, 0.72, 0, size ?? 1.8, 0.06, 0.8, 'wood'); part(0, 0, 0, (size ?? 1.8) - 0.3, 0.72, 0.5, 'wood', MOVE); break;
      case 'desk': part(0, 0, 0, 1.5, 0.75, 0.75, 'wood'); break;
      case 'cabinet': part(0, 0, 0, 0.9, 1.35, 0.45, 'sheet'); break;
      case 'locker': part(0, 0, 0, 1.2, 1.95, 0.5, 'sheet'); break;
      case 'dumpster': part(0, 0, 0, 1.9, 1.3, 1.1, 'steel'); break;
      case 'rubble': part(0, 0, 0, (size ?? 1.6) * 0.8, 0.34, (size ?? 1.6) * 0.7, 'concrete'); break;
      case 'tyres': part(0, 0, 0, 0.75, 0.85, 0.75, 'fabric'); break;
      case 'bunk': part(0, 0, 0, 0.95, 0.5, 2, 'fabric'); break;
      case 'ammoBox': part(0, 0, 0, 1, 0.55, 0.6, 'steel'); break;
      case 'board': part(0, 0, 0, 1.5, 2, 0.12, 'sheet'); break;
      case 'armourRack': part(0, 0, 0, 0.6, 1.6, 0.5, 'steel'); break;
      case 'medBox': part(0, 0, 0, 0.55, 0.7, 0.24, 'sheet'); break;
      case 'forklift': part(0, 0.1, -0.2, 1.1, 1.05, 2, 'steel'); part(0, 0.1, 1, 0.9, 2, 0.16, 'steel', MOVE | BULLET); break;
      case 'generator': part(0, 0, 0, 1.1, 1.25, 2.1, 'steel'); break;
      case 'fence': part(0, 0, 0, size ?? 3, 2.1, 0.06, 'sheet', MOVE); break;
      case 'monitor': case 'cone': case 'papers': case 'sign': case 'strip': case 'pipe': case 'cable': case 'chair': case 'target': case 'radiator': case 'tarp': case 'weeds': case 'suitcase': break;
    }
  }

  /** Closed shipping container, 6 or 12 metres long. */
  container(x: number, z: number, yaw: number, length: 6 | 12, mat: MaterialId, y = 0): void {
    this.box(x, y, z, length === 12 ? 12.19 : 6.06, 2.59, 2.44, mat, { yaw });
  }

  /** Container with both ends open, to walk through. */
  openContainer(x: number, z: number, yaw: number, mat: MaterialId): void {
    const c = Math.cos(yaw), s = Math.sin(yaw), t = 0.06;
    const put = (lx: number, y: number, lz: number, w: number, h: number, d: number, m: MaterialId): void => this.box(x + c * lx + s * lz, y, z - s * lx + c * lz, w, h, d, m, { yaw });
    put(0, 0, 0, 6.06, 0.12, 2.44, 'wood');
    put(0, 0.12, 1.19, 6.06, 2.41, t, mat); put(0, 0.12, -1.19, 6.06, 2.41, t, mat);
    put(0, 2.53, 0, 6.06, t, 2.44, mat);
  }
}
