import { type V3, approach } from '../core/math.ts';
import type { GateDef, LiftDef } from '../levels/types.ts';
import { type Box, BULLET, MOVE, SIGHT } from './collision.ts';
import type { GameSim } from './game.ts';

/** Anything the player can operate: switches, locks, panels, transmitters and papers. */
export interface Machine {
  id: string;
  look: 'lever' | 'keypad' | 'panel' | 'transmitter' | 'document' | 'none';
  /** Where the hand goes. */
  pos: V3;
  yaw: number;
  /** What the prompt says, or null while there is nothing to do. */
  label: () => string | null;
  /** Seconds the player has to stay with it. */
  time: number;
  use: () => void;
  /** Its lamp: off, green, amber or red. */
  lamp: 'off' | 'green' | 'amber' | 'red';
}

/** Closes off a zone until it is unlocked. Slides away once, before anybody arrives. */
export class Gate {
  readonly def: GateDef; readonly box: Box; readonly open: boolean;
  constructor(g: GameSim, def: GateDef, open: boolean) {
    this.def = def; this.open = open; const o = open ? def.open : { x: 0, y: 0, z: 0 };
    this.box = g.world.add({ x: def.x + o.x, y: def.y + o.y, z: def.z + o.z, hx: def.hx, hy: def.hy, hz: def.hz, yaw: def.yaw, flags: open && def.open.y > 1 ? 0 : MOVE | SIGHT | BULLET, surface: 'steel' }, true);
  }
}

const SPEED = 1.15, FENCE = 1.3;

/** Goods lift: a platform between two landings, with a mesh gate at each that only opens when the platform is there. */
export class Lift {
  readonly def: LiftDef;
  /** Height of the platform's surface. */
  y: number;
  goal: number;
  /** 0 shut to 1 raised. */
  gates = { low: 0, high: 1 };
  readonly powered: boolean;
  private readonly floor: Box; private readonly fences: Record<'low' | 'high', Box>; private readonly g: GameSim;

  constructor(g: GameSim, def: LiftDef, powered: boolean) {
    this.g = g; this.def = def; this.powered = powered; this.y = this.goal = def.high; if (!powered) this.gates.high = 0;
    this.floor = g.world.add({ x: def.x, y: this.y - 0.1, z: def.z, hx: def.hx + 0.1, hy: 0.1, hz: def.hz + 0.1, flags: MOVE | SIGHT | BULLET, surface: 'steel', tag: 'lift' }, true);
    const fence = (y: number): Box => g.world.add({ x: def.x, y: y + FENCE, z: def.z + def.hz + 0.1, hx: def.hx + 0.14, hy: FENCE, hz: 0.03, flags: MOVE, surface: 'steel' }, true);
    this.fences = { low: fence(def.low), high: fence(def.high) }; this.settle();
  }

  get moving(): boolean { return Math.abs(this.y - this.goal) > 1e-3; }
  aboard(p: V3): boolean { return Math.abs(p.x - this.def.x) < this.def.hx && Math.abs(p.z - this.def.z) < this.def.hz && Math.abs(p.y - this.y) < 0.5; }
  private at(end: 'low' | 'high'): boolean { return Math.abs(this.y - this.def[end]) < 1e-3 && !this.moving; }
  private settle(): void { for (const e of ['low', 'high'] as const) { const f = this.fences[e]; f.y = this.def[e] + FENCE + this.gates[e] * 2.5; f.flags = this.gates[e] > 0.6 ? 0 : MOVE; } this.floor.y = this.y - 0.1; }

  send(to: 'low' | 'high'): void {
    if (this.goal === this.def[to]) return;
    this.goal = this.def[to]; this.g.emit({ type: 'machine', kind: 'lift', on: true, pos: { x: this.def.x, y: this.y + 1, z: this.def.z }, noise: 18 });
  }

  step(dt: number): void {
    if (!this.powered) return;
    const was = this.moving, here = [this.g.player.pos, ...this.g.enemies.filter((e) => !e.dead).map((e) => e.pos)];
    // Nobody may stand under a closing gate.
    const blocked = (e: 'low' | 'high'): boolean => here.some((p) => Math.abs(p.y - this.def[e]) < 2 && Math.abs(p.x - this.def.x) < this.def.hx + 0.4 && Math.abs(p.z - (this.def.z + this.def.hz + 0.1)) < 0.42);
    let shut = true;
    for (const e of ['low', 'high'] as const) {
      const want = this.at(e) ? 1 : 0; if (!want && this.gates[e] > 0 && blocked(e)) { shut = false; continue; }
      this.gates[e] = approach(this.gates[e], want, dt * 1.5); if (!want && this.gates[e] > 0.4) shut = false;
    }
    if (was && shut) {
      const rider = this.aboard(this.g.player.pos) && this.g.player.body.grounded; this.y = approach(this.y, this.goal, SPEED * dt);
      if (rider) this.g.player.pos.y = this.y;
      if (!this.moving) this.g.emit({ type: 'machine', kind: 'lift', on: false, pos: { x: this.def.x, y: this.y + 1, z: this.def.z }, noise: 12 });
    }
    this.settle();
  }
  /** Whether the player should wait for it, for the prompt. */
  near(p: V3): boolean { return Math.hypot(p.x - this.def.x, p.z - this.def.z) < 5; }
}
