import type { ZoneId } from '../levels/types.ts';
import type { FactionId } from './factions.ts';
import type { ItemId } from './items.ts';

export type ClientId = 'halcyon' | 'relief' | 'desk';
export interface ClientDef { id: ClientId; name: string; about: string }

/** The people on the other end of the landline. They pay; they never explain more than they must. */
export const CLIENTS: Record<ClientId, ClientDef> = {
  halcyon: { id: 'halcyon', name: 'Halcyon Mutual', about: 'Insurers. They still send people in, because paying you costs less than paying out.' },
  relief: { id: 'relief', name: 'Crossing Relief', about: 'Volunteers who run the camp east of the cordon. They pay late, but they always pay.' },
  desk: { id: 'desk', name: 'The Night Desk', about: 'What is left of a newspaper. They buy paper, tapes and names.' },
};

export type ContractType = 'intel' | 'recover' | 'eliminate' | 'search' | 'signal';
export const CONTRACT_TYPES: ContractType[] = ['intel', 'recover', 'eliminate', 'search', 'signal'];
export const TYPE_LABEL: Record<ContractType, string> = { intel: 'Recover intelligence', recover: 'Retrieve lost supplies', eliminate: 'Eliminate a target', search: 'Search a facility', signal: 'Investigate a signal' };

/** Who holds each zone, how hard its contracts are and what the danger pays. */
export const ZONES: Record<ZoneId, { faction: FactionId; danger: string; difficulty: [1 | 2 | 3, 1 | 2 | 3]; pay: number; next: ZoneId[];
  /** How many may fire at the player at the same moment, how many of those aim well, how many squads leave their posts for one fight, and the chance that a low-risk soldier is only a guard. */
  guns: number; aim: number; answer: number; green: number }> = {
  forest: { faction: 'hollow', danger: 'Low', difficulty: [1, 2], pay: 0.85, next: ['downtown'], guns: 2, aim: 1, answer: 1, green: 0.7 },
  downtown: { faction: 'ashline', danger: 'Medium', difficulty: [1, 3], pay: 1, next: ['forest', 'industrial', 'underground'], guns: 3, aim: 2, answer: 2, green: 0.45 },
  industrial: { faction: 'meridian', danger: 'High', difficulty: [2, 3], pay: 1.35, next: ['downtown', 'underground'], guns: 3, aim: 1, answer: 2, green: 0.45 },
  underground: { faction: 'meridian', danger: 'Very high', difficulty: [3, 3], pay: 1.7, next: ['downtown', 'industrial'], guns: 4, aim: 2, answer: 2, green: 0.45 },
};
export const DIFFICULTY_LABEL = ['', 'Low', 'Medium', 'High'] as const;

export type OptionalType = 'kills' | 'value' | 'healthy' | 'tag' | 'containers';

interface Template { /** Only offered in these zones. */ zones?: ZoneId[]; client: ClientId; type: ContractType; title: string; brief: string }
/** `{place}`, `{count}` and `{name}` are filled in when the contract is made. */
export const TEMPLATES: Template[] = [
  { client: 'halcyon', type: 'intel', title: 'Unsettled claim', zones: ['downtown'], brief: 'A claims assessor stayed at work after the sirens and never came out. The case is still at {place}. It is sealed. Keep it that way.' },
  { client: 'halcyon', type: 'intel', title: 'Paper trail', brief: 'Our auditors need one document case from {place}. Somebody cleared the building first and logged nothing missing, which is what worries us.' },
  { client: 'desk', type: 'intel', title: 'Eleven minutes', brief: 'The long-range lines died eleven minutes before the evacuation order. Someone at {place} wrote down the times. Bring us the case.' },
  { client: 'desk', type: 'intel', title: 'Late edition', brief: 'One of our stringers hid a case at {place} on the last night. We have the story. We need the proof.' },
  { client: 'relief', type: 'recover', title: 'Cold chain', brief: '{count} of our medical cases never left the district. A driver saw them carried into {place}. People here are rationing insulin.' },
  { client: 'relief', type: 'recover', title: 'What we left behind', brief: 'We abandoned {count} medical cases at {place} when the shooting started. Whoever holds the ground now has no use for them. We do.' },
  { client: 'halcyon', type: 'recover', title: 'Goods in transit', brief: '{count} insured cases stopped moving at {place}. Bring them out and the policyholder never needs to learn how.' },
  { client: 'desk', type: 'eliminate', title: 'Editorial decision', brief: '{name} stops everyone who tries to walk out with a notebook. Two of ours did not come back. {name} works from {place}.' },
  { client: 'relief', type: 'eliminate', title: 'Toll road', zones: ['forest', 'downtown'], brief: '{name} takes half of every convoy as a toll, and last week took a driver as well. You will find {name} around {place}.' },
  { client: 'halcyon', type: 'eliminate', title: 'Risk reduction', brief: 'Our actuaries put one name on eleven claims: {name}. Last seen at {place}. Close the file.' },
  { client: 'desk', type: 'eliminate', title: 'No comment', zones: ['industrial', 'underground'], brief: '{name} runs the clearance teams that visit people who recorded that night. We know the face now. {name} is at {place}.' },
  { client: 'halcyon', type: 'search', title: 'Loss adjustment', brief: 'We paid out on {place} and never saw it. Go through the files and the fittings there and tell us what is really left.' },
  { client: 'desk', type: 'search', title: 'Second reading', brief: 'Somebody has been through {place} before us and taken only paper. Look at what they left. What is missing is the story.' },
  { client: 'relief', type: 'search', title: 'Roll call', brief: 'Families keep asking about {place}. Look through what is there, names, lists, anything. We will do the telling.' },
  { client: 'desk', type: 'signal', title: 'Dead air', brief: 'A short-range set near {place} repeats the same six seconds all night. We will lend you a receiver. Find the transmitter and record it.' },
  { client: 'halcyon', type: 'signal', title: 'Tracker', brief: 'One of our missing consignments has woken up and is calling from {place}. Find what is sending and copy its log.' },
  { client: 'relief', type: 'signal', title: 'Still sending', brief: 'We hear a carrier tone from {place}. It may be a person holding a key down. It may be nothing. Please go and look.' },
];

export const OBJECTIVE_ITEM: Partial<Record<ContractType, ItemId>> = { intel: 'dossier', recover: 'medCase' };

/** Pay for the primary objective by difficulty, before variation. */
export const REWARD = {
  money: { intel: [0, 900, 1350, 1900], recover: [0, 1000, 1500, 2100], eliminate: [0, 1100, 1600, 2300], search: [0, 950, 1400, 2000], signal: [0, 950, 1400, 2000] } as Record<ContractType, number[]>,
  xp: [0, 320, 480, 700], rep: [0, 8, 12, 18],
  optional: { money: 0.22, xp: 80 },
};

/** Experience for things done along the way. Kept in part when the deployment fails. */
export const XP = { kill: 30, head: 15, container: 6, extract: 120, partial: 0.4 };
/** Total experience needed for each level, from level 1. */
export const LEVELS = [0, 500, 1200, 2100, 3200, 4600, 6300, 8300, 10600, 13200, 16200, 19600, 23400, 27600, 32200, 37200, 42600, 48400, 54600, 61200];
export const levelOf = (xp: number): number => { let l = 1; while (l < LEVELS.length && xp >= LEVELS[l]) l++; return l; };
/** Hardest contract offered at a level. */
export const maxDifficulty = (level: number): 1 | 2 | 3 => (level >= 5 ? 3 : level >= 2 ? 2 : 1);

export const EXTRACT = { seconds: 10 };
/** Things to inspect in a search, and seconds for each and for a recording. */
export const FIELDWORK = { records: 3, inspect: 2.2, record: 5, hears: 70 };
