import { type V3, clamp01, copy, len, lerp, mad, mul, norm } from '../core/math.ts';
import { NOISE } from '../data/balance.ts';
import { SURFACES } from '../data/surfaces.ts';
import type { WeaponDef } from '../data/weapons.ts';
import { type Box, BULLET } from './collision.ts';
import type { ActorId, Zone } from './events.ts';
import { hitBody } from './hitbox.ts';
import type { GameSim } from './game.ts';
import { coneDir } from './hitbox.ts';

export interface Projectile {
  id: number;
  /** Shared by all pellets of one shot. */
  shotId: number;
  owner: ActorId;
  def: WeaponDef;
  pos: V3;
  vel: V3;
  travelled: number;
  energy: number;
  tracer: boolean;
  age: number;
  hitActors: ActorId[];
  missed: ActorId[];
  inside: Box | null;
}

const MAX_RANGE = 260;

/** Damage after falloff and penetration losses. */
export function damageAt(def: WeaponDef, distance: number, energy: number, zone: Zone): number {
  const [a, b, min] = def.falloff;
  const f = lerp(1, min, clamp01((distance - a) / (b - a)));
  return def.damage * f * energy * (zone === 'head' ? def.headMul : zone === 'limb' ? def.limbMul : 1);
}

/** Energy left after crossing `thickness` metres, or 0 when the round stops. */
export function penetrate(surface: keyof typeof SURFACES, thickness: number, pen: number, energy: number): number {
  const resist = SURFACES[surface].resist;
  if (!Number.isFinite(resist)) return 0;
  const left = energy - (resist * thickness) / pen;
  return left > 0.12 ? left : 0;
}

/** Bullets are simulated in flight, so near misses, tracers and travel time all come from one place. */
export function stepProjectiles(g: GameSim, dt: number): void {
  const list = g.projectiles;
  for (let i = list.length - 1; i >= 0; i--) {
    if (!stepOne(g, list[i], dt)) { list[i] = list[list.length - 1]; list.pop(); }
  }
}

function stepOne(g: GameSim, p: Projectile, dt: number): boolean {
  const speed = len(p.vel);
  let dir = mul(p.vel, 1 / speed);
  let left = speed * dt;
  const start = copy(p.pos);
  let alive = true;
  for (let guard = 0; guard < 8 && left > 0 && alive; guard++) {
    const wall = g.world.raycast(p.pos, dir, left, BULLET, p.inside ?? undefined);
    let best = wall ? wall.t : left, victim = -1, zone: Zone = 'torso';
    for (const a of g.actors()) {
      if (a.id === p.owner || a.dead || p.hitActors.includes(a.id)) continue;
      const h = hitBody(a.pose, p.pos, dir, best);
      if (h && h.t < best) { best = h.t; victim = a.id; zone = h.zone; }
    }
    const at = mad(p.pos, dir, best);
    if (victim >= 0) {
      p.hitActors.push(victim);
      const dmg = damageAt(p.def, p.travelled + best, p.energy, zone);
      g.applyHit(victim, p, zone, at, dir, dmg);
      // A round loses most of its energy in a body.
      p.energy -= 0.55 / p.def.pen;
      if (p.energy <= 0.12) { alive = false; }
      p.pos = mad(at, dir, 0.01); p.travelled += best; left -= best + 0.01;
      continue;
    }
    p.pos = at; p.travelled += best; left -= best;
    if (!wall) break;
    const surface = wall.box.surface;
    const normal = { x: wall.nx, y: wall.ny, z: wall.nz };
    const dynamic = g.world.dynamic.includes(wall.box);
    g.emit({ type: 'impact', pos: at, normal, dir, surface, exit: false, energy: p.energy, dynamic, noise: p.owner === 0 ? NOISE.impact : undefined });
    g.onBoxHit(wall.box, at, normal, dir, p);
    const energy = penetrate(surface, wall.tExit - wall.t, p.def.pen, p.energy);
    if (energy <= 0) { alive = false; break; }
    // Continue from the far side, slightly deflected.
    const out = mad(at, dir, wall.tExit - wall.t);
    if (!wall.box.breakable) g.emit({ type: 'impact', pos: out, normal: copy(dir), dir, surface, exit: true, energy, dynamic });
    p.travelled += wall.tExit - wall.t; left -= wall.tExit - wall.t;
    p.energy = energy; p.pos = mad(out, dir, 0.002); p.inside = wall.box;
    dir = coneDir(dir, (1 - energy) * 3, g.rng.next(), g.rng.next());
  }
  nearMisses(g, p, start, dir);
  p.vel = mul(dir, speed);
  p.vel.y -= 9.8 * dt;
  p.age += dt;
  return alive && p.travelled < MAX_RANGE && p.pos.y > -14;
}

function nearMisses(g: GameSim, p: Projectile, from: V3, dir: V3): void {
  const seg = { x: p.pos.x - from.x, y: p.pos.y - from.y, z: p.pos.z - from.z };
  const l2 = seg.x * seg.x + seg.y * seg.y + seg.z * seg.z;
  if (l2 < 1e-6) return;
  for (const a of g.actors()) {
    if (a.id === p.owner || a.dead || p.hitActors.includes(a.id) || p.missed.includes(a.id)) continue;
    // Enemies ignore rounds from their own side.
    if (a.id > 0 && p.owner > 0 && g.sameSide(a.id, p.owner)) continue;
    const c = { x: a.pose.pos.x, y: a.pose.pos.y + lerp(1.5, 1, a.pose.crouch), z: a.pose.pos.z };
    const t = clamp01(((c.x - from.x) * seg.x + (c.y - from.y) * seg.y + (c.z - from.z) * seg.z) / l2);
    const q = { x: from.x + seg.x * t, y: from.y + seg.y * t, z: from.z + seg.z * t };
    const d = Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z);
    if (d < 2.4 && (t < 1 || l2 < 0.01)) {
      p.missed.push(a.id);
      g.emit({ type: 'nearMiss', pos: q, dir: norm(dir), distance: d, victim: a.id });
      a.suppress(d, p.owner);
    }
  }
}
