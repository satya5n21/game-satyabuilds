import type { V3 } from '../core/math.ts';
import type { GameSim } from '../sim/game.ts';
import type { Profile } from '../sim/profile.ts';
import { type Settings, keyName } from './settings.ts';

export interface Tip { id: string; text: string; /** Where to go, marked with a sign. */ at?: { name: string; pos: V3 } }

/** Below this much light the eye cannot make out a room. */
const DARK = 0.02;
const SECONDS = 9;

/** Teaches the first deployment, one thing at a time and only when it matters. Quiet from the second one on. */
export class Coach {
  private done = new Set<string>(); private current: Tip | null = null; private t = 0; private torch = false;

  reset(): void { this.done.clear(); this.current = null; this.t = 0; this.torch = false; }

  /** What to say in the shelter before anyone has left it. */
  shelter(g: GameSim, p: Profile, s: Settings): Tip | null {
    if (p.tally.deployments > 0) return null;
    const c = p.contract, st = g.level.stations?.find((x) => x.kind === (c ? 'deploy' : 'missions')); if (!st) return null;
    return c ? { id: 'leave', text: `Contract taken. Leave through the blast door with ${keyName(s.keys.interact)}. The lockers hold spare gear.`, at: { name: 'Blast door', pos: st.pos } }
      : { id: 'board', text: `Choose a contract at the board. Walk up to it and press ${keyName(s.keys.interact)}.`, at: { name: 'Contract board', pos: st.pos } };
  }

  /** What to say in the field during the first deployment. */
  field(g: GameSim, p: Profile, s: Settings, light: number, dt: number): Tip | null {
    const m = g.mission, q = g.player; if (!m || m.outcome || q.dead || p.tally.deployments !== 1) return null;
    this.torch ||= q.torch;
    if (this.current) {
      this.t -= dt; const id = this.current.id, moot = (id === 'torch' && this.torch) || (id === 'search' && m.searched > 0) || (id === 'heal' && q.health > 60) || (id === 'out' && !!m.leaving);
      if (this.t > 0 && !moot) return this.current;
      this.current = null;
    }
    const k = (a: keyof Settings['keys']): string => keyName(s.keys[a]), h = q.hands.supplies;
    const say = (id: string, when: boolean, text: string): boolean => { if (!when || this.done.has(id)) return false; this.done.add(id); this.current = { id, text }; this.t = SECONDS; return true; };
    void (say('heal', q.health < 50 && h.medkit > 0 && !q.bleeding, `You are hurt. Get behind cover and press ${k('medkit')} to use a medkit.`)
      || say('out', m.primaryDone(), 'You have what you came for. Reach a way out and stay there for ten seconds.')
      || say('goal', true, `Follow the orange sign. ${k('objective')} shows it again, with every way out.`)
      || say('torch', light < DARK && !this.torch, `${k('torch')} turns on your flashlight. Enemies can see it too.`)
      || say('search', m.searched === 0 && g.target?.kind === 'search', `Search this with ${k('interact')}. What you carry out is yours to keep or sell.`));
    return this.current;
  }
}
