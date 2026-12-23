import type { V3 } from '../../core/math.ts';
import type { Enemy } from './enemy.ts';

/** Shared knowledge of one group. Members only learn things through sight, sound or a callout they can hear. */
export class Squad {
  readonly id: string;
  readonly members: Enemy[] = [];
  /** Members allowed to shoot at full accuracy, so a group does not delete the player at once. */
  readonly tokens: { holder: Enemy; until: number }[] = [];
  flanker: Enemy | null = null;
  /** The one member moving up while the others cover. */
  advancer: Enemy | null = null;
  lastCallout = -99;
  /** When this squad last fired at the player. The first burst after a calm spell is a warning. */
  lastFired = -99;
  warnings = 0;
  constructor(id: string) { this.id = id; }

  alive(): Enemy[] { return this.members.filter((m) => !m.dead); }

  /** Up to two members aim properly at any moment. */
  requestToken(e: Enemy, now: number): boolean {
    for (let i = this.tokens.length - 1; i >= 0; i--) if (this.tokens[i].until < now || this.tokens[i].holder.dead) this.tokens.splice(i, 1);
    const own = this.tokens.find((t) => t.holder === e);
    if (own) return true;
    if (this.tokens.length >= 2) return false;
    this.tokens.push({ holder: e, until: now + 2.6 });
    return true;
  }
}

/** What one enemy believes about the player. */
export interface Knowledge {
  pos: V3;
  time: number;
  /** Radius in metres within which the player probably is. */
  error: number;
  seen: boolean;
}
