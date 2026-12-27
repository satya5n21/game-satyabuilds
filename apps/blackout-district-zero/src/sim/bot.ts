import { type V3, angleDelta, clamp, dist, dist2d, pitchOf, sub, wrapAngle, yawOf } from '../core/math.ts';
import type { ExtractionDef } from '../levels/types.ts';
import { SIGHT } from './collision.ts';
import type { GameSim } from './game.ts';
import { type PlayerInput, idleInput } from './player.ts';

/** What a deployment asks for next, and how close is close enough. */
interface Errand { pos: V3; near: number; pick: boolean }

/**
 * Plays the game through the same input the keyboard uses. Used for soak tests, both headless and in the
 * browser (`?bot`). It is deliberately average: it hunts, shoots, leans, heals and gets itself killed.
 */
export class Bot {
  private path: V3[] = [];
  private goal: V3 | null = null;
  private t = 0;
  private burst = 0;
  private strafe = 1;
  private strafeT = 0;
  private last: V3 = { x: 0, y: 0, z: 0 };
  private stuck = 0;
  private errand: Errand | null = null;
  private out: ExtractionDef | null = null;
  /** Turning speed in radians per second. */
  skill = 5;

  drive(g: GameSim, dt: number): PlayerInput {
    const p = g.player, h = p.hands, i = idleInput();
    if (p.dead) return i;
    this.t += dt; this.strafeT -= dt; this.burst -= dt;
    const eye = p.eye();
    let foe = null, fd = Infinity;
    for (const e of g.enemies) {
      if (e.dead) continue;
      const d = dist(e.pos, p.pos);
      if (d < fd && d < 60 && g.world.clear(eye, { x: e.pos.x, y: e.pos.y + (e.crouch > 0.5 ? 0.9 : 1.3), z: e.pos.z }, SIGHT)) { fd = d; foe = e; }
    }
    if (h.weapon && h.active === 2 && h.slots[0]) i.slot = 0;
    if (h.weapon && !h.weapon.chambered && h.spareRounds(h.weapon) === 0 && h.state === 'ready') i.slot = h.active === 0 && h.slots[1] ? 1 : 2;

    this.errand = g.mission ? this.next(g) : null;
    if ((g.mission?.leaving || g.working) && !foe) { this.path = []; return i; }
    if (foe) {
      const aim = sub({ x: foe.pos.x, y: foe.pos.y + (foe.crouch > 0.5 ? 0.85 : 1.25), z: foe.pos.z }, eye);
      const dy = angleDelta(p.yaw, yawOf(aim)), dp = pitchOf(aim) - p.pitch, s = this.skill * dt;
      p.look(-clamp(dy, -s, s), clamp(dp, -s, s));
      i.ads = fd > 7;
      const on = Math.abs(dy) < 0.035 + 0.3 / Math.max(fd, 1) && Math.abs(dp) < 0.06;
      if (on && this.burst < -0.25) this.burst = 0.35;
      if (on && this.burst > 0) { i.fire = true; i.firePressed = Math.floor(this.t * 6) !== Math.floor((this.t - dt) * 6); }
      if (this.strafeT <= 0) { this.strafe = g.rng.pick([-1, 0, 1]); this.strafeT = g.rng.range(0.5, 1.4); }
      i.right = this.strafe; i.lean = this.strafe * 0.5; i.crouch = fd > 18 && this.strafe === 0;
      this.path = []; this.goal = null;
    } else {
      const e = this.errand, at = e && dist2d(e.pos, p.pos) < e.near && Math.abs(e.pos.y - p.pos.y) < 1.9;
      if (e && at && e.pick) {
        // Look at the thing and take it.
        const aim = sub(e.pos, eye), dy = angleDelta(p.yaw, yawOf(aim)), dp = pitchOf(aim) - p.pitch, s = this.skill * dt;
        p.look(-clamp(dy, -s, s), clamp(dp, -s, s)); this.path = []; this.goal = null; this.stuck = 0;
        i.interact = Math.abs(dy) < 0.05 && Math.abs(dp) < 0.05 && Math.floor(this.t * 3) !== Math.floor((this.t - dt) * 3); return i;
      }
      if (e && (!this.goal || !this.path.length || dist2d(this.goal, e.pos) > 3)) { this.goal = { ...e.pos }; this.path = g.nav.path(p.pos, e.pick ? this.stand(g, e.pos) : e.pos) ?? []; }
      else if (!e && (!this.goal || dist2d(this.goal, p.pos) < 1.2 || !this.path.length)) {
        const live = g.enemies.filter((e) => !e.dead);
        const to = live.length && g.rng.chance(0.75) ? g.rng.pick(live).pos : g.nav.pos(g.rng.pick(g.nav.within(p.pos, 30, 4)));
        this.goal = { ...to };
        this.path = g.nav.path(p.pos, to) ?? [];
      }
      const n = this.path[0];
      if (n) {
        if (dist2d(n, p.pos) < 0.45) this.path.shift();
        const want = yawOf(sub(n, p.pos)), dy = angleDelta(p.yaw, want), s = this.skill * dt;
        p.look(-clamp(dy, -s, s), clamp(-p.pitch, -s, s));
        const rel = wrapAngle(want - p.yaw);
        i.forward = Math.cos(rel); i.right = -Math.sin(rel);
        i.sprint = this.path.length > 1 && p.stamina > 45 && Math.abs(rel) < 0.4;
      }
      if (h.weapon && h.state === 'ready' && (h.weapon.mag ? h.weapon.mag.rounds < h.weapon.def.capacity * 0.6 : h.weapon.tube < 4)) i.reload = h.spareRounds(h.weapon) > 0;
      if (p.bleeding) i.bandage = h.supplies.bandage > 0 && h.state === 'ready';
      else if (p.health < 55) i.medkit = h.supplies.medkit > 0 && h.state === 'ready';
      if (h.state === 'use') { i.forward *= 0.3; i.right *= 0.3; i.sprint = false; i.reload = false; }
    }
    // Blocked: open a door, jump, or pick another goal.
    this.stuck = dist2d(p.pos, this.last) < 0.012 && !foe && h.state !== 'use' ? this.stuck + dt : 0;
    this.last = { ...p.pos };
    if (g.target?.kind === 'door' && !g.target.door.open) i.interact = this.stuck > 0.1;
    if (this.stuck > 0.6) i.jump = true;
    if (this.stuck > 1.4) { this.goal = null; this.path = []; this.stuck = 0; }
    return i;
  }

  private next(g: GameSim): Errand | null {
    const m = g.mission!, c = m.contract, p = g.player.pos;
    if (!m.primaryDone()) {
      const work = c.type === 'search' ? g.machines.find((q) => q.id.startsWith('record:') && q.lamp === 'green') : c.type === 'signal' ? m.transmitter : null;
      if (work) return { pos: work.pos, near: 1.35, pick: !g.working };
      if (c.item) { const left = g.pickups.filter((q) => !q.taken && q.item.id === c.item).sort((a, b) => a.id - b.id)[0]; if (left) return { pos: left.pos, near: 1.35, pick: true }; }
      else { const man = g.enemies.find((e) => !e.dead && e.title); if (man) return { pos: man.pos, near: 1, pick: false }; }
    }
    // Decide once, or two equally close ways out would pull it back and forth.
    const out = this.out ??= m.exits.filter((e) => m.isOpen(e)).sort((a, b) => dist2d(a.pos, p) - dist2d(b.pos, p))[0];
    return { pos: out.pos, near: 1, pick: false };
  }
  /** A spot on the floor from which something can be seen and reached. */
  private stand(g: GameSim, t: V3): V3 {
    for (let r = 0.8; r < 1.35; r += 0.15) for (let a = 0; a < 16; a++) {
      const n = g.nav.nearest({ x: t.x + Math.cos(a * 0.393) * r, y: t.y - 0.7, z: t.z + Math.sin(a * 0.393) * r }), q = n < 0 ? null : g.nav.pos(n);
      if (q && g.nav.reachable(n) && dist2d(q, t) < 1.3 && Math.abs(q.y - t.y) < 1.8 && g.world.clear({ x: q.x, y: q.y + 1.62, z: q.z }, { x: t.x, y: t.y + 0.06, z: t.z }, SIGHT)) return q;
    }
    return t;
  }
}
