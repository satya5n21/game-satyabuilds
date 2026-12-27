import { type V3, dist2d, norm, sub, yawOf, angleDelta } from '../../core/math.ts';
import type { Rng } from '../../core/rng.ts';
import { type CollisionWorld, BULLET, SIGHT } from '../collision.ts';
import type { NavGrid } from '../nav.ts';

export interface CoverPick {
  hide: V3;
  /** Where to stand to shoot. Equal to `hide` for low cover, which is fired over. */
  peek: V3;
  low: boolean;
}

const at = (p: V3, h: number): V3 => ({ x: p.x, y: p.y + h, z: p.z });

/** Whether the threat can hit someone crouching here. */
export const hiddenFrom = (w: CollisionWorld, p: V3, threatEye: V3): boolean =>
  !w.clear(threatEye, at(p, 0.95), BULLET) && !w.clear(threatEye, at(p, 0.55), BULLET);

/** Best nearby cover against a threat, preferring places that can shoot back. */
export function findCover(
  w: CollisionWorld, nav: NavGrid, rng: Rng, from: V3, threatEye: V3, taken: V3[],
  want: { maxMove: number; minThreat: number; idealThreat: number; awayFrom?: boolean; /** Only cover at least this many metres nearer to the threat. */ closer?: number },
): CoverPick | null {
  const near: { s: number; i: number }[] = [];
  const dNow = dist2d(from, threatEye);
  for (let i = 0; i < nav.cover.length; i++) {
    const c = nav.cover[i];
    const move = dist2d(c.pos, from) + Math.abs(c.pos.y - from.y) * 3;
    if (move > want.maxMove) continue;
    const threat = dist2d(c.pos, threatEye);
    if (threat < want.minThreat || (want.awayFrom && threat < dNow + 2) || (want.closer && threat > dNow - want.closer)) continue;
    if (taken.some((t) => dist2d(t, c.pos) < 1.8 && Math.abs(t.y - c.pos.y) < 1.5)) continue;
    near.push({ i, s: move + Math.abs(threat - want.idealThreat) * 0.55 + rng.next() * 4 });
  }
  near.sort((a, b) => a.s - b.s);
  let fallback: CoverPick | null = null;
  for (let n = 0; n < Math.min(near.length, 26); n++) {
    const c = nav.cover[near[n].i];
    if (!hiddenFrom(w, c.pos, threatEye)) continue;
    if (w.clear(at(c.pos, 1.5), threatEye, SIGHT)) return { hide: c.pos, peek: c.pos, low: true };
    // Tall cover: a step to the side must open a line of fire.
    for (const a of nav.neighbours(c.node)) {
      for (const b of [a, ...nav.neighbours(a)]) {
        const p = nav.pos(b);
        if (w.clear(at(p, 1.5), threatEye, SIGHT)) return { hide: c.pos, peek: p, low: false };
      }
    }
    fallback ??= { hide: c.pos, peek: c.pos, low: false };
  }
  return fallback;
}

/** A position to the side of or behind the target that is not in its current view. */
export function findFlank(w: CollisionWorld, nav: NavGrid, rng: Rng, from: V3, target: V3, alliesFrom: V3): V3 | null {
  const axis = yawOf(sub(alliesFrom, target));
  const side = rng.sign();
  const nodes = nav.within(target, 17, 3);
  let best: V3 | null = null, bs = Infinity;
  for (let i = 0; i < 40 && nodes.length; i++) {
    const p = nav.pos(rng.pick(nodes));
    const d = dist2d(p, target);
    if (d < 6 || Math.abs(p.y - target.y) > 3.6) continue;
    const off = angleDelta(axis, yawOf(sub(p, target)));
    const a = Math.abs(off);
    if (a < 0.95) continue;
    const s = dist2d(p, from) * 0.5 + Math.abs(d - 10) + (Math.sign(off) === side ? 0 : 4) - a * 3;
    if (s < bs && w.clear(at(p, 1.5), at(target, 1.2), SIGHT)) { bs = s; best = p; }
  }
  return best;
}

/** Points worth checking around a last known position: hidden corners first. */
export function searchPoints(w: CollisionWorld, nav: NavGrid, rng: Rng, around: V3, from: V3, radius: number, count: number): V3[] {
  const nodes = nav.within(around, radius, 3);
  const out: V3[] = [];
  for (let i = 0; i < 40 && out.length < count && nodes.length; i++) {
    const p = nav.pos(rng.pick(nodes));
    if (Math.abs(p.y - around.y) > 3.5 || out.some((o) => dist2d(o, p) < 4) || dist2d(p, around) < 2) continue;
    if (i < 26 && w.clear(at(p, 1.2), at(from, 1.6), SIGHT)) continue;
    out.push(p);
  }
  return out;
}

export const towards = (a: V3, b: V3): V3 => norm(sub(b, a));
