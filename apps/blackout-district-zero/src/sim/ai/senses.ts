import { type V3, DEG, angleDelta, clamp, clamp01, dist, lerp, yawOf } from '../../core/math.ts';
import type { TierDef } from '../../data/enemies.ts';
import { type CollisionWorld, SIGHT } from '../collision.ts';
import { type Pose, bodyPoints } from '../hitbox.ts';

export interface Glimpse { fraction: number; point: V3 | null }

/** How much of a body can be seen from a point. This is the only way an enemy can ever see the player. */
export function glimpse(world: CollisionWorld, eye: V3, target: Pose): Glimpse {
  const b = bodyPoints(target);
  const chest = { x: (b.neck.x + b.hips.x) / 2, y: b.hips.y + (b.neck.y - b.hips.y) * 0.65, z: (b.neck.z + b.hips.z) / 2 };
  let fraction = 0, point: V3 | null = null;
  if (world.clear(eye, b.head, SIGHT)) { fraction += 0.4; point = b.head; }
  if (world.clear(eye, b.hips, SIGHT)) { fraction += 0.2; point = b.hips; }
  if (world.clear(eye, chest, SIGHT)) { fraction += 0.4; point = chest; }
  return { fraction, point };
}

export interface SightInput {
  eye: V3; lookYaw: number; target: Pose; targetSpeed: number; fraction: number;
  /** Light on the target, 0 dark to 1 bright. */
  light: number;
}

/** Awareness gained per second from what is visible. Zero outside the vision cone or beyond range. */
export function sightGain(tier: TierDef, s: SightInput): number {
  if (s.fraction <= 0) return 0;
  const d = dist(s.eye, s.target.pos);
  const range = tier.sight.range * lerp(0.5, 1, s.light);
  if (d > range) return 0;
  const to = { x: s.target.pos.x - s.eye.x, y: 0, z: s.target.pos.z - s.eye.z };
  const off = Math.abs(angleDelta(s.lookYaw, yawOf(to)));
  const half = tier.sight.halfAngle * DEG;
  // Very close bodies are noticed at the edge of vision too.
  if (off > half && !(d < 2.2 && off < 100 * DEG)) return 0;
  const centre = lerp(1, 0.3, clamp01(off / half));
  const near = Math.pow(clamp01(1 - d / range), 1.3) * 2.6 + (d < 7 ? (7 - d) * 0.7 : 0) + 0.12;
  const stance = lerp(1, 0.6, s.target.crouch);
  const motion = s.targetSpeed < 0.3 ? 0.65 : clamp(0.75 + s.targetSpeed * 0.16, 0.75, 1.6);
  return tier.sight.gain * s.fraction * centre * near * stance * motion * lerp(0.35, 1.1, s.light);
}
