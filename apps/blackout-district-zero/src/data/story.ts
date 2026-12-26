import type { ZoneId } from '../levels/types.ts';
import type { ClientId, ContractType } from './contracts.ts';

/**
 * Hand-made contracts, each done once. They agree with `documents.ts`: the lines died at 02:41, the notices were printed
 * three days before, there was no gas, and Meridian Containment is carrying something out through the goods lift.
 */
export type StoryId = 'first-call' | 'eleventh' | 'no-gas' | 'low-axle' | 'harrow-gate' | 'nine-tonnes';
export interface StoryDef {
  id: StoryId; type: ContractType; client: ClientId; title: string; brief: string; place: string; spots: number[]; difficulty: 1 | 2 | 3; target?: string;
  /** Story contracts that come first, and how well the client must know the player. */
  after: StoryId[]; standing: number;
  money: number; xp: number; rep: number;
  /** The call after it is done. */
  reveal: string; opens?: ZoneId;
}
export const STORY: StoryDef[] = [
  { id: 'first-call', type: 'search', client: 'desk', title: 'The first call', place: 'post', spots: [0, 1, 2], difficulty: 1, after: [], standing: 0, money: 1100, xp: 380, rep: 16,
    brief: 'The army closed Ferry Road at half past three that morning. We want to know who told them to, and what they were told. Go through the papers at cordon post 3.',
    reveal: 'Half past three, for a gas leak. They asked for masks and were told they would not need them. Whoever gave that order knew there was no gas.' },
  { id: 'eleventh', type: 'intel', client: 'desk', title: 'Printed on the 11th', place: 'shops', spots: [1], difficulty: 1, after: ['first-call'], standing: 1, money: 1250, xp: 420, rep: 16,
    brief: 'The evacuation notices were set and printed by a small shop on Harrow Street. The printer kept the job sheet. It is in a case at the shops. We need the date on it.',
    reveal: 'The job sheet says 11 October. The lines died on the 14th. Somebody ordered the evacuation three days before there was a reason for one, and paid in cash.' },
  { id: 'no-gas', type: 'intel', client: 'halcyon', title: 'No gas', place: 'records', spots: [2], difficulty: 1, after: ['eleventh'], standing: 1, money: 1700, xp: 520, rep: 18,
    brief: 'Four thousand claims for a gas leak, and not one gas company has reported it. The inspection file for the works is at the District Records Office. If the main was sound, somebody owes us a great deal of money.',
    reveal: 'Pressure normal, no defects, inspected two days before. And a slip asking for every copy to go to Meridian Containment, Mercer Street. That is a tenant of the old shelter under the metro.' },
  { id: 'low-axle', type: 'signal', client: 'relief', title: 'Low on the axle', place: 'fuel', spots: [0], difficulty: 1, after: ['eleventh'], standing: 1, money: 1600, xp: 520, rep: 18,
    brief: 'Grey trucks pass our camp every night without plates. They go in riding high and come out riding low. One of our drivers hid a recorder with a transmitter at the Low Road fuel station, where they stop. Record what it has.',
    reveal: 'Two voices and an engine. "Ring sections go first. The lift takes nine tonnes, no more." They are taking something apart and carrying it out through the works, behind the Harrow Gate.' },
  { id: 'harrow-gate', type: 'eliminate', client: 'halcyon', title: 'The Harrow Gate', place: 'garage', spots: [], target: 'Quartermaster Lorne', difficulty: 2, after: ['no-gas', 'low-axle'], standing: 1, money: 2200, xp: 700, rep: 20,
    brief: 'The gate to the works has one keyholder on this side: an Ashline quartermaster called Lorne, who sells passage to Meridian and keeps the gate shut for everybody else. Lorne works from the Mercer Street garage. Take Lorne out of the arrangement.',
    reveal: 'With Lorne gone, the Harrow Gate stands open. The Industrial Zone is yours to walk into. Meridian Containment holds it, and they are better equipped than anybody you have met.', opens: 'industrial' },
  { id: 'nine-tonnes', type: 'search', client: 'desk', title: 'Nine tonnes', place: 'lifthouse', spots: [0, 1, 2], difficulty: 2, after: ['harrow-gate'], standing: 1, money: 2900, xp: 850, rep: 22,
    brief: 'The goods lift at the works goes down further than any cellar. Its register will say what went down, and what has been coming up since the 14th. Read it, all of it, and come back.',
    reveal: 'Down: cable, copper rings, a cooling plant and twelve beds. Up: nothing but sealed cases. There is a whole facility under the district, with a name on its crates: STILL AIR. We will find you a way down. Give us time.' },
];
export const STORY_IDS = STORY.map((s) => s.id);
