import { type V3, angleDelta, clamp, dist, dist2d, pitchOf, sub, wrapAngle, yawOf } from '../core/math.ts';
import { SIGHT } from './collision.ts';
import type { GameSim } from './game.ts';
import { type PlayerInput, idleInput } from './player.ts';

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
      if (!this.goal || dist2d(this.goal, p.pos) < 1.2 || !this.path.length) {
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
    this.stuck = dist(p.pos, this.last) < 0.012 && !foe && h.state !== 'use' ? this.stuck + dt : 0;
    this.last = { ...p.pos };
    if (g.target?.kind === 'door' && !g.target.door.open) i.interact = this.stuck > 0.1;
    if (this.stuck > 0.6) i.jump = true;
    if (this.stuck > 1.4) { this.goal = null; this.stuck = 0; }
    return i;
  }
}
