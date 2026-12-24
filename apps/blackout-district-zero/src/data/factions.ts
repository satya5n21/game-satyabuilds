import type { TierId } from './enemies.ts';
import type { WeaponId } from './weapons.ts';

export type FactionId = 'hollow' | 'ashline' | 'meridian';

export interface FactionDef {
  id: FactionId;
  name: string;
  /** "An Ashline soldier", "A Hollow Road guard". */
  article: 'A' | 'An';
  about: string;
  /** What each tier carries, by chance. */
  weapons: Record<TierId, [WeaponId, number][]>;
  /** What they call their own ranks. */
  ranks: Record<TierId, string>;
  /** Named contract targets. */
  officers: string[];
  /** Changes to the shared tiers. Loose patrols notice less and push sooner; strict ones the reverse. */
  sight: number; reaction: number; aggression: number; flank: number;
  /** Seconds spent at each patrol stop. */
  linger: [number, number];
  helmet: number;
  /** Voice: pitch compared with the common one, and how much a radio speaker colours it. */
  voice: { pitch: number; radio: number };
  /** Things said on patrol, when nothing is wrong. */
  chatter: string[];
}

export const FACTIONS: Record<FactionId, FactionDef> = {
  hollow: {
    id: 'hollow', name: 'Hollow Road', article: 'A', about: 'Smugglers and scavengers who worked these woods long before the cordon. The evacuation was the best thing that ever happened to them.',
    weapons: { guard: [['vesk9', 0.45], ['brack12', 0.35], ['tarnp9', 0.2]], soldier: [['vesk9', 0.55], ['brack12', 0.45]], heavy: [['brack12', 1]] },
    ranks: { guard: 'lookout', soldier: 'gunman', heavy: 'enforcer' }, officers: ['Old Marrick', 'Tess Corrigan', 'Dutch Oren', 'The Ferryman', 'Bram Sallow'],
    sight: 0.85, reaction: 1.2, aggression: 1.35, flank: 1.2, linger: [2.5, 7], helmet: 0, voice: { pitch: 0.86, radio: 0 },
    chatter: ['Two grey trucks again last night. Same as before all this.', 'Marrick says keep off the mast. Nothing up there works anyway.', 'My sister called from the exchange once. Buried line. Clear as a bell.', 'They pay double and never look at you. I do not like it.', 'You hear that? No. Me neither. That is what I mean.'],
  },
  ashline: {
    id: 'ashline', name: 'Ashline', article: 'An', about: 'Soldiers of the cordon who stopped answering orders. They hold Downtown street by street and still salute each other.',
    weapons: { guard: [['ar6', 0.35], ['vesk9', 0.45], ['tarnp9', 0.2]], soldier: [['ar6', 0.8], ['vesk9', 0.2]], heavy: [['ar6', 1]] },
    ranks: { guard: 'guard', soldier: 'soldier', heavy: 'heavy' }, officers: ['Sergeant Kessler', 'Lieutenant Dray', 'Corporal Voss', 'Sergeant Hale', 'Captain Ruhl', 'Lieutenant Marsh', 'Corporal Adeyo', 'Sergeant Tolland'],
    sight: 1, reaction: 1, aggression: 1, flank: 1, linger: [1.4, 4.5], helmet: 1, voice: { pitch: 1, radio: 0 },
    chatter: ['Post four, all quiet. If anybody still writes that down.', 'Who gives the gas masks back if there never was any gas?', 'Radio is dead past the second block. Same as every night.', 'Captain says nobody goes into the metro. Fine by me.', 'I was on the road when it started. Phones went first. Then the order came.'],
  },
  meridian: {
    id: 'meridian', name: 'Meridian Containment', article: 'A', about: 'The contractor hired to make the district safe. Clean uniforms, new rifles, and nobody will say who they report to.',
    weapons: { guard: [['ar6', 0.5], ['vesk9', 0.5]], soldier: [['ar6', 0.85], ['vesk9', 0.15]], heavy: [['ar6', 1]] },
    ranks: { guard: 'guard', soldier: 'operator', heavy: 'heavy' }, officers: ['Site Lead Aldane', 'Supervisor Reiss', 'Controller Pryce', 'Site Lead Okonjo', 'Supervisor Lund'],
    sight: 1.12, reaction: 0.85, aggression: 0.9, flank: 0.9, linger: [0.8, 2], helmet: 1.5, voice: { pitch: 0.95, radio: 1 },
    chatter: ['Sector clear. Continuing.', 'Ring section four goes up tonight. Nobody signs for it.', 'Do not say the project name on an open channel.', 'Paper first, tapes second. Then people.', 'Power has been off for months and it still hums. Do not ask me.'],
  },
};
