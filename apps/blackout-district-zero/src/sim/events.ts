import type { V3 } from '../core/math.ts';
import type { DocumentId } from '../data/documents.ts';
import type { SurfaceId } from '../data/surfaces.ts';
import type { WeaponId } from '../data/weapons.ts';

/** 0 is the player. Enemies count up from 1. */
export type ActorId = number;
export type Zone = 'head' | 'torso' | 'limb';
export type MechSound =
  | 'magOut' | 'magIn' | 'bolt' | 'boltLock' | 'pumpBack' | 'pumpForward' | 'shell' | 'dry' | 'selector' | 'draw' | 'holster' | 'rustle'
  | 'magTap' | 'bandage' | 'medkit' | 'pickup' | 'search' | 'open';
export type Callout =
  | 'suspicious' | 'nothing' | 'contact' | 'lost' | 'searching' | 'reloading' | 'flanking' | 'covering' | 'advancing' | 'hit' | 'manDown'
  | 'retreat' | 'suppressed' | 'giveUp' | 'body' | 'radio' | 'alarm' | 'pushing' | 'chatter';

/**
 * Everything that happens in the simulation. Audio, effects, HUD and enemy hearing all consume the same
 * events, so what the player hears and what the enemies hear cannot drift apart.
 * `noise` is the open-air distance in metres at which enemies notice it.
 */
export type GameEvent = { noise?: number } & (
  | { type: 'shot'; actor: ActorId; weapon: WeaponId; pos: V3; dir: V3; /** Fired through a suppressor. */ quiet?: boolean }
  | { type: 'impact'; pos: V3; normal: V3; dir: V3; surface: SurfaceId; exit: boolean; energy: number; dynamic: boolean }
  | { type: 'hit'; victim: ActorId; attacker: ActorId; zone: Zone; pos: V3; dir: V3; damage: number; armoured: boolean; killed: boolean; weapon: WeaponId }
  | { type: 'nearMiss'; pos: V3; dir: V3; distance: number; victim: ActorId }
  | { type: 'step'; actor: ActorId; pos: V3; surface: SurfaceId; loudness: number }
  | { type: 'land'; actor: ActorId; pos: V3; surface: SurfaceId; speed: number }
  | { type: 'vault'; actor: ActorId; pos: V3 }
  | { type: 'mech'; actor: ActorId; sound: MechSound; weapon?: WeaponId; pos: V3 }
  | { type: 'casing'; actor: ActorId; weapon: WeaponId; pos: V3 }
  | { type: 'callout'; actor: ActorId; line: Callout; pos: V3 }
  | { type: 'door'; pos: V3; open: boolean }
  | { type: 'glass'; pos: V3; tag: string; normal: V3 }
  | { type: 'target'; index: number; pos: V3; zone: 'plate' | 'centre' }
  | { type: 'bleed'; started: boolean }
  | { type: 'heal'; item: 'bandage' | 'medkit' }
  | { type: 'notice'; text: string }
  | { type: 'cleared' }
  | { type: 'station'; kind: 'missions' | 'stash' | 'supplier' | 'deploy' | 'range' | 'leave' | 'archive' | 'workshop' | 'clinic' }
  | { type: 'opened'; name: string }
  | { type: 'objective'; text: string; done: boolean }
  | { type: 'extract'; phase: 'start' | 'tick' | 'left' | 'done'; name: string; left: number }
  | { type: 'machine'; kind: 'lift' | 'generator' | 'lock' | 'wires'; on: boolean; pos: V3 }
  | { type: 'alarm'; phase: 'calling' | 'raised' | 'stopped' | 'coming'; how: 'radio' | 'panel'; pos: V3 }
  | { type: 'document'; id: DocumentId }
  | { type: 'beep'; strength: number }
  | { type: 'playerDied'; attacker: ActorId; weapon: WeaponId | null; zone: Zone | null; distance: number }
);
