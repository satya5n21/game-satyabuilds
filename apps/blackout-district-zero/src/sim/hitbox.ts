import { type V3, add, cross, dirFrom, dot, lerp, mad, mix3, rightOf, sub } from '../core/math.ts';
import type { Zone } from './events.ts';

/** What the hit test needs to know about a body. Shared by the player and every enemy. */
export interface Pose { pos: V3; yaw: number; crouch: number; lean: number }

export interface BodyPoints { head: V3; neck: V3; hips: V3; shoulderL: V3; shoulderR: V3; hands: V3; hipL: V3; hipR: V3; footL: V3; footR: V3 }

export const HEAD_RADIUS = 0.135;

export function bodyPoints(p: Pose): BodyPoints {
  const r = rightOf(p.yaw), f = dirFrom(p.yaw, 0), c = p.crouch, l = p.lean * 0.38;
  const at = (side: number, y: number, fwd: number, lean: number): V3 => ({
    x: p.pos.x + r.x * (side + l * lean) + f.x * fwd, y: p.pos.y + y, z: p.pos.z + r.z * (side + l * lean) + f.z * fwd,
  });
  const hip = lerp(0.95, 0.5, c), neck = lerp(1.46, 0.98, c);
  return {
    head: at(0, lerp(1.65, 1.14, c), 0.06, 1), neck: at(0, neck, 0.02, 0.85), hips: at(0, hip, 0, 0.1),
    shoulderL: at(-0.19, neck - 0.05, 0.02, 0.8), shoulderR: at(0.19, neck - 0.05, 0.02, 0.8), hands: at(0.03, neck - 0.14, 0.42, 0.8),
    hipL: at(-0.1, hip, 0, 0), hipR: at(0.1, hip, 0, 0), footL: at(-0.12, 0.06, lerp(0, 0.28, c), 0), footR: at(0.12, 0.06, lerp(0, -0.12, c), 0),
  };
}

/** Distance along a unit ray to a capsule, or Infinity. */
export function rayCapsule(o: V3, d: V3, a: V3, b: V3, r: number, max: number): number {
  // Closest approach between the ray and the segment, then step back to the surface.
  const u = sub(b, a), w = sub(o, a);
  const uu = dot(u, u), du = dot(d, u), dw = dot(d, w), uw = dot(u, w);
  const den = uu - du * du;
  let s = den > 1e-8 ? (uw - dw * du) / den : 0;
  s = s < 0 ? 0 : s > 1 ? 1 : s;
  const q = mad(a, u, s);
  const t = dot(sub(q, o), d);
  const c = mad(o, d, t), e = sub(c, q), d2 = dot(e, e);
  if (d2 > r * r) return Infinity;
  const hit = t - Math.sqrt(r * r - d2);
  return hit >= 0 && hit <= max ? hit : Infinity;
}

/** Nearest body part hit by a ray. */
export function hitBody(p: Pose, o: V3, d: V3, max: number): { t: number; zone: Zone } | null {
  // Quick reject against a bounding capsule.
  const base = { x: p.pos.x, y: p.pos.y + 0.4, z: p.pos.z };
  if (rayCapsule(o, d, base, { x: base.x, y: p.pos.y + 1.5, z: base.z }, 0.75, max + 1) === Infinity && len2d(o, p.pos) > 1) return null;
  const b = bodyPoints(p);
  let best = Infinity, zone: Zone = 'torso';
  const tryPart = (a: V3, c: V3, r: number, z: Zone): void => {
    const t = rayCapsule(o, d, a, c, r, max);
    if (t < best) { best = t; zone = z; }
  };
  tryPart(b.head, add(b.head, { x: 0, y: 0.05, z: 0 }), HEAD_RADIUS, 'head');
  tryPart(b.hips, mix3(b.hips, b.neck, 0.86), 0.195, 'torso');
  tryPart(b.hipL, b.footL, 0.095, 'limb');
  tryPart(b.hipR, b.footR, 0.095, 'limb');
  tryPart(b.shoulderL, b.hands, 0.06, 'limb');
  tryPart(b.shoulderR, b.hands, 0.06, 'limb');
  return best === Infinity ? null : { t: best, zone };
}

const len2d = (a: V3, b: V3): number => Math.hypot(a.x - b.x, a.z - b.z);

/** Random direction inside a cone (degrees) around a unit vector. `u` and `v` are 0..1 random numbers. */
export function coneDir(d: V3, degrees: number, u: number, v: number): V3 {
  if (degrees <= 0) return d;
  const up = Math.abs(d.y) > 0.95 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
  const a = cross(d, up), al = Math.hypot(a.x, a.y, a.z);
  const right = { x: a.x / al, y: a.y / al, z: a.z / al }, top = cross(right, d);
  const r = Math.tan((degrees * Math.PI) / 180) * Math.sqrt(u), th = v * Math.PI * 2;
  const x = r * Math.cos(th), y = r * Math.sin(th);
  const o = { x: d.x + right.x * x + top.x * y, y: d.y + right.y * x + top.y * y, z: d.z + right.z * x + top.z * y };
  const l = Math.hypot(o.x, o.y, o.z);
  return { x: o.x / l, y: o.y / l, z: o.z / l };
}
