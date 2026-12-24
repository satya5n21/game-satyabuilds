import { type V3, rightOf } from '../core/math.ts';
import { MATERIAL_SURFACE, type MaterialId, type SurfaceId } from '../data/surfaces.ts';
import { BULLET, MOVE, SIGHT } from '../sim/collision.ts';
import type { ContainerKind } from '../data/loot.ts';
import type { DocumentId } from '../data/documents.ts';
import type { AlarmDef, BoxDef, CapDef, ContainerDef, DocSpot, DoorDef, LampDef, PaneDef, PropDef, PropKind } from './types.ts';

export const SOLID = MOVE | SIGHT | BULLET;
/** Face bits for `skip`. */
export const FACE = { px: 1, nx: 2, py: 4, ny: 8, pz: 16, nz: 32 } as const;

/** Where hands reach a container: distance ahead of its centre, and height. */
const REACH_AT: Record<ContainerKind, [ahead: number, up: number]> = {
  desk: [-0.46, 0.6], cabinet: [0.32, 0.8], locker: [0.35, 1.2], crate: [0, 0], duffel: [0, 0.4], safe: [0.36, 0.45], register: [0, 0.3], medBox: [0.2, 0.4], ammoBox: [0, 0.66], fridge: [0.42, 1.1], suitcase: [0, 0.34], toolChest: [0.34, 0.6], dresser: [0.33, 0.6], car: [0.4, 1.02],
};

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
  readonly containers: ContainerDef[] = [];
  readonly caps: CapDef[] = [];
  readonly docs: DocSpot[] = [];
  readonly alarms: AlarmDef[] = [];
  private seed = 1;
  /** Level of the lowest floor, whose underside is never seen. */
  readonly floor: number;
  /** Keeps ids of joined zones apart. */
  private tag: string;
  constructor(tag = '', floor = 0) { this.tag = tag; this.floor = floor; }

  /** Something to read, lying flat. */
  doc(doc: DocumentId, x: number, y: number, z: number, yaw = 0): void { this.docs.push({ doc, pos: { x, y, z }, yaw }); }
  /** Alarm panel on a wall. Its front faces along the prop's front. */
  alarm(x: number, z: number, yaw: number, y = 0): void {
    this.prop('alarmPanel', x, z, yaw, { y: y + 1.15 });
    this.alarms.push({ id: `${this.tag}a${this.alarms.length}`, pos: { x: x - Math.sin(yaw) * 0.16, y: y + 1.35, z: z - Math.cos(yaw) * 0.16 }, yaw });
  }
  /** Closes an opening for the light bake only. */
  cap(x0: number, x1: number, z0: number, z1: number, y: number, h: number): void { this.caps.push({ x: (x0 + x1) / 2, y: y + h / 2, z: (z0 + z1) / 2, hx: (x1 - x0) / 2, hy: h / 2, hz: (z1 - z0) / 2 }); }

  /** A prop that can be searched. */
  loot(kind: Exclude<ContainerKind, 'car'>, x: number, z: number, yaw = 0, o: { y?: number; size?: number } = {}): void {
    this.prop(kind, x, z, yaw, o);
    const [a, up] = kind === 'crate' ? [0, (o.size ?? 1) + 0.1] : REACH_AT[kind];
    this.containers.push({ id: `${this.tag}c${this.containers.length}`, kind, pos: { x: x - Math.sin(yaw) * a, y: (o.y ?? 0) + up, z: z - Math.cos(yaw) * a } });
  }
  /** A parked car whose glove box can be reached through the side window. */
  lootCar(x: number, z: number, yaw: number, y = 0): void {
    this.prop('car', x, z, yaw, { y });
    const r = rightOf(yaw), f = { x: -Math.sin(yaw), z: -Math.cos(yaw) };
    for (const s of [1]) this.containers.push({ id: `${this.tag}c${this.containers.length}`, kind: 'car', pos: { x: x + r.x * 0.98 * s + f.x * 0.2, y: y + 1, z: z + r.z * 0.98 * s + f.z * 0.2 } });
  }
  /** Drivable slope with fine invisible steps under it. Climbs along yaw 0 = -Z from `z`. */
  ramp(x: number, z: number, y0: number, y1: number, width: number, length: number): void {
    const n = Math.ceil((y1 - y0) / 0.105), rise = (y1 - y0) / n, run = length / n;
    this.props.push({ kind: 'ramp', x, y: y0, z, yaw: 0, seed: this.seed++, dims: [width, y1 - y0, length] });
    for (let i = 0; i < n; i++) { const top = y0 + rise * (i + 1); this.collider(x, Math.max(y0 - 0.02, top - 0.4), z - (i + 0.5) * run, width, Math.min(0.4, top - y0 + 0.02), run, 'concrete'); }
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, mat: MaterialId, o: BoxOptions = {}): void {
    if (w <= 0.001 || h <= 0.001 || d <= 0.001) return;
    this.boxes.push({
      x, y: y + h / 2, z, hx: w / 2, hy: h / 2, hz: d / 2, yaw: o.yaw ?? 0, mat, surface: o.surface ?? MATERIAL_SURFACE[mat],
      flags: o.flags ?? SOLID, visible: o.visible ?? true, skip: (o.skip ?? 0) | (y <= this.floor + 0.001 && y > this.floor - 0.1 ? FACE.ny : 0), texels: o.texels ?? 4,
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
          this.panes.push({ id: `${this.tag}p${this.panes.length}`, x: x1 + ux * c, y: y + (p.y0 + p.y1) / 2, z: z1 + uz * c, hx: half - 0.04, hy: (p.y1 - p.y0) / 2 - 0.05, yaw });
        }
      }
      if (p.door) {
        const f = p.frame ? 0.07 : 0;
        this.doors.push({
          id: `${this.tag}d${this.doors.length}`, hinge: { x: x1 + ux * (a + f), y: y + p.y0, z: z1 + uz * (a + f) }, width: p.w - f * 2, height: p.y1 - p.y0 - f,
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
      case 'duffel': part(0, 0, 0, 0.75, 0.32, 0.36, 'fabric', MOVE); break;
      case 'safe': part(0, 0, 0, 0.62, 0.82, 0.56, 'steel'); break;
      case 'register': break;
      case 'fridge': part(0, 0, 0, 0.72, 1.8, 0.7, 'sheet'); break;
      case 'toolChest': part(0, 0, 0, 0.85, 0.92, 0.5, 'steel'); break;
      case 'dresser': part(0, 0, 0, 1.15, 0.9, 0.5, 'wood'); break;
      case 'bed': part(0, 0, 0, 1.5, 0.52, 2.05, 'fabric'); break;
      case 'sofa': part(0, 0, 0, 1.95, 0.45, 0.85, 'fabric'); part(0, 0.45, -0.32, 1.95, 0.38, 0.2, 'fabric'); break;
      case 'stove': part(0, 0, 0, 0.62, 0.9, 0.62, 'steel'); break;
      case 'counter': part(0, 0, 0, size ?? 2.4, 1.02, 0.62, 'wood'); break;
      case 'rack': part(0, 0, 0, size ?? 2.4, 1.52, 0.62, 'sheet'); break;
      case 'bus': part(0, 0.35, 0, 2.5, 0.95, 10.4, 'steel'); part(0, 1.3, 0, 2.46, 1.1, 10.3, 'glass', MOVE | BULLET); part(0, 2.4, 0, 2.5, 0.55, 10.4, 'sheet'); part(0, 0, 3.4, 2.3, 0.5, 1, 'fabric'); part(0, 0, -3.1, 2.3, 0.5, 1, 'fabric'); break;
      case 'trafficLight': part(0, 0, 0, 0.16, 3.4, 0.16, 'steel'); break;
      case 'bench': part(0, 0, 0, 1.7, 0.46, 0.5, 'wood'); break;
      case 'planter': part(0, 0, 0, size ?? 1.6, 0.62, 0.8, 'concrete'); break;
      case 'mapTable': part(0, 0, 0, 2.2, 0.92, 1.2, 'wood'); break;
      case 'stash': part(0, 0, 0, 2.6, 2.1, 0.62, 'steel'); break;
      case 'acUnit': part(0, 0, 0, 1.3, 1, 0.9, 'sheet'); break;
      case 'waterTank': part(0, 0, 0, 1.9, 2.5, 1.9, 'steel'); break;
      case 'tent': for (const s of [-1.48, 1.48]) part(s, 0, 0, 0.06, 1.75, 4, 'fabric', SIGHT); part(0, 0, -2, 3, 2.2, 0.06, 'fabric', SIGHT); break;
      case 'blastDoor': part(0, 0, 0, 2.4, 2.6, 0.3, 'steel'); break;
      case 'corkboard': part(0, 0, 0, 1.9, 0.02, 0.06, 'wood', 0); break;
      case 'tree': part(0, 0, 0, 0.34, 3, 0.34, 'wood'); break;
      case 'hatch': part(0, 0, 0, 1.3, 0.1, 1.3, 'steel'); break;
      case 'pine': part(0, 0, 0, 0.42, 4.5, 0.42, 'wood'); this.caps.push({ x, y: y + 5.4, z, hx: 0.95, hy: 1.9, hz: 0.95, soft: true }); break;
      // Bushes hide whoever is inside or behind them, and stop nothing else.
      case 'bush': { const s = size ?? 1.6; part(0, 0, 0, s * 0.95, 1.25, s * 0.95, 'fabric', SIGHT); break; }
      case 'rock': { const s = size ?? 1.6; part(0, 0, 0, s * 0.92, s * 0.62, s * 0.72, 'concrete'); break; }
      case 'log': part(0, 0, 0, size ?? 3.4, 0.5, 0.5, 'wood'); break;
      case 'campfire': part(0, 0, 0, 0.9, 0.28, 0.9, 'concrete'); break;
      case 'transmitter': part(0, 0, 0, 0.7, 1.1, 0.5, 'steel'); break;
      case 'mast': part(0, 0, 0, 1, 14, 1, 'steel', MOVE | BULLET); break;
      case 'press': part(0, 0, 0, 2.4, 1.15, 1.9, 'steel'); part(0, 1.15, 0.5, 2.4, 1.9, 0.8, 'steel'); break;
      case 'conveyor': part(0, 0.62, 0, 0.95, 0.3, size ?? 6, 'steel'); part(0, 0, 0, 0.7, 0.62, (size ?? 6) - 0.2, 'steel', MOVE); break;
      case 'tank': { const s = size ?? 4; part(0, 0, 0, s * 0.92, s * 1.1, s * 0.42, 'steel'); part(0, 0, 0, s * 0.42, s * 1.1, s * 0.92, 'steel'); part(0, 0, 0, s * 0.72, s * 1.1, s * 0.72, 'steel'); break; }
      case 'drums': part(0, 0, 0, 1.2, 1.02, 1.2, 'sheet'); break;
      case 'serverRack': part(0, 0, 0, 0.8, 2.1, 1, 'sheet'); break;
      case 'labBench': part(0, 0, 0, size ?? 2.4, 0.92, 0.8, 'steel'); break;
      case 'gurney': part(0, 0.5, 0, 0.7, 0.3, 1.95, 'fabric'); break;
      case 'scanner': for (const s of [-0.62, 0.62]) part(s, 0, 0, 0.2, 2.3, 0.6, 'steel'); part(0, 2.1, 0, 1.44, 0.2, 0.6, 'steel'); break;
      case 'core': part(0, 0, 0, 3.4, 5.6, 3.4, 'steel'); part(0, 0, 0, 4.6, 1.1, 4.6, 'steel'); break;
      case 'fuelPump': part(0, 0, 0, 0.85, 1.7, 0.5, 'sheet'); break;
      case 'truck': part(0, 0.5, 2.9, 2.4, 2.2, 1.9, 'steel'); part(0, 0.7, -1.3, 2.45, 0.5, 6, 'steel'); part(0, 1.2, -1.3, 2.45, 2.1, 6, 'sheet'); part(0, 0, 0, 2, 0.7, 7.4, 'steel', MOVE | BULLET); break;
      case 'alarmPanel': case 'keypad': case 'lever':
      case 'awning': case 'phone': case 'ramp':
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
