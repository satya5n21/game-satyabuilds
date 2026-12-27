import { type V3, copy, dist, dist2d } from '../core/math.ts';
import { ZONE_NAME } from '../levels/district.ts';
import type { ZoneId } from '../levels/types.ts';
import { Enemy } from './ai/enemy.ts';
import { Squad } from './ai/squad.ts';
import { SIGHT } from './collision.ts';
import type { GameSim } from './game.ts';
import type { Machine } from './machines.ts';

/** How often each zone can send more people during one deployment. */
export const REINFORCEMENTS: Record<ZoneId, number> = { forest: 1, downtown: 1, industrial: 2, underground: 2 };

/** Alarms and what follows them. Help walks in from the edges of the zone, never into view, and runs out. */
export class Response {
  readonly budget: Record<ZoneId, number> = { ...REINFORCEMENTS };
  readonly panels: Machine[] = [];
  private coming: { t: number; pos: V3; squad: Squad }[] = [];
  private readonly g: GameSim;

  constructor(g: GameSim) {
    this.g = g;
    for (const a of g.level.alarms ?? []) {
      const m: Machine = {
        id: `alarm:${a.id}`, look: 'panel', pos: a.pos, yaw: a.yaw, time: 1.6, lamp: 'green', label: () => (m.lamp === 'green' ? 'Cut the alarm' : null),
        use: () => { m.lamp = 'off'; g.emit({ type: 'machine', kind: 'wires', on: false, pos: copy(a.pos), noise: 4 }); g.player.notice('Alarm panel disabled'); },
      };
      this.panels.push(m); g.machines.push(m);
    }
  }

  left(s: Squad): number { return s.zone ? this.budget[s.zone] : 0; }
  panelNear(p: V3, reach: number): Machine | null {
    return this.panels.filter((m) => m.lamp === 'green' && Math.abs(m.pos.y - 1.35 - p.y) < 2.5 && dist2d(m.pos, p) < reach).sort((a, b) => dist2d(a.pos, p) - dist2d(b.pos, p))[0] ?? null;
  }

  raise(by: Squad, at: V3, how: 'radio' | 'panel', from: V3): void {
    if (!this.left(by)) return;
    this.budget[by.zone!]--;
    if (how === 'panel') { const m = this.panelNear(from, 3); if (m) m.lamp = 'red'; }
    this.coming.push({ t: this.g.rng.range(7, 12), pos: copy(at), squad: by });
    this.g.emit({ type: 'alarm', phase: 'raised', how, pos: copy(from) });
  }

  step(dt: number): void {
    for (let i = this.coming.length - 1; i >= 0; i--) {
      const c = this.coming[i]; c.t -= dt;
      if (c.t <= 0 && this.arrive(c)) this.coming.splice(i, 1); else if (c.t <= 0) c.t = 1.5;
    }
  }

  /** Puts a fresh squad at the nearest way in that the player can neither see nor is close to. */
  private arrive(c: { t: number; pos: V3; squad: Squad }): boolean {
    const { g } = this, zone = c.squad.zone!, eye = g.player.eye();
    const hidden = (q: V3): boolean => [0.4, 1.2, 1.8].every((h) => !g.world.clear(eye, { x: q.x, y: q.y + h, z: q.z }, SIGHT));
    const spot = (g.level.reinforcements ?? []).filter((r) => r.zone === zone && dist(r.pos, g.player.pos) > 26 && hidden(r.pos)).sort((a, b) => dist2d(a.pos, c.pos) - dist2d(b.pos, c.pos))[0];
    if (!spot) return false;
    const hard = (g.mission?.contract.difficulty ?? 2) > 1, squad = new Squad(`${ZONE_NAME[zone]} reinforcements`, c.squad.faction, zone);
    const tiers = (['soldier', hard ? 'soldier' : 'guard', c.squad.faction === 'meridian' && hard && g.rng.chance(0.4) ? 'heavy' : 'guard'] as const).slice(0, hard ? 3 : 2);
    tiers.forEach((tier, i) => {
      const pos = g.nav.pos(g.nav.nearest({ x: spot.pos.x + (i - 1) * 0.9, y: spot.pos.y, z: spot.pos.z + (i % 2) * 0.9 })), e = new Enemy(g, g.newActor(), squad, { tier, pos, yaw: 0, route: [copy(c.pos), pos] });
      g.enemies.push(e); e.summon(c.pos);
    });
    g.squads.push(squad); g.emit({ type: 'alarm', phase: 'coming', how: 'radio', pos: copy(spot.pos) });
    return true;
  }
}
