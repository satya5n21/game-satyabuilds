import type { V3 } from '../core/math.ts';
import type { MaterialId, SurfaceId } from '../data/surfaces.ts';
import type { TierId } from '../data/enemies.ts';
import type { WeaponId } from '../data/weapons.ts';
import type { ContainerKind } from '../data/loot.ts';
import type { FactionId } from '../data/factions.ts';
import type { DocumentId } from '../data/documents.ts';
import type { ItemId } from '../data/items.ts';

export type ZoneId = 'forest' | 'downtown' | 'industrial' | 'underground';

export interface BoxDef {
  x: number; y: number; z: number; hx: number; hy: number; hz: number; yaw: number;
  mat: MaterialId;
  surface: SurfaceId;
  /** Collision flags; 0 means decoration only. */
  flags: number;
  visible: boolean;
  /** Faces to leave out: bits for +x, -x, +y, -y, +z, -z. */
  skip: number;
  /** Lightmap texels per metre. */
  texels: number;
}

export type PropKind =
  | 'car' | 'van' | 'barrier' | 'barrel' | 'lamp' | 'pallet' | 'sandbags' | 'crate' | 'shelf' | 'table' | 'desk' | 'chair' | 'cabinet' | 'pipe'
  | 'cable' | 'dumpster' | 'cone' | 'rubble' | 'tyres' | 'strip' | 'floodlight' | 'papers' | 'sign' | 'bunk' | 'ammoBox' | 'medBox' | 'board'
  | 'target' | 'locker' | 'radiator' | 'fence' | 'tarp' | 'forklift' | 'generator' | 'armourRack' | 'monitor' | 'weeds' | 'suitcase'
  | 'duffel' | 'safe' | 'register' | 'fridge' | 'toolChest' | 'dresser' | 'bed' | 'sofa' | 'stove' | 'bus' | 'trafficLight' | 'bench' | 'planter' | 'awning' | 'counter' | 'rack'
  | 'ramp' | 'mapTable' | 'phone' | 'stash' | 'acUnit' | 'waterTank' | 'tent' | 'hatch' | 'blastDoor' | 'corkboard' | 'tree'
  | 'pine' | 'bush' | 'rock' | 'log' | 'campfire' | 'alarmPanel' | 'transmitter' | 'mast' | 'press' | 'conveyor' | 'tank' | 'drums' | 'serverRack' | 'labBench' | 'gurney' | 'scanner' | 'core' | 'fuelPump' | 'keypad' | 'lever' | 'truck';

export interface PropDef { kind: PropKind; x: number; y: number; z: number; yaw: number; seed: number; size?: number; text?: string; /** Width, height and length, for props without a fixed size. */ dims?: [number, number, number] }

/** Static lamp, baked into the light data. */
export interface LampDef { pos: V3; color: [number, number, number]; power: number; radius: number; dir?: V3; cone?: number; cookie?: boolean }

export interface DoorDef { id: string; hinge: V3; width: number; height: number; yaw: number; swing: number; mat: 'wood' | 'steel'; open: boolean }
export interface PaneDef { id: string; x: number; y: number; z: number; hx: number; hy: number; yaw: number }

export type StationKind = 'ammo' | 'medical' | 'armour' | 'board' | 'missions' | 'stash' | 'supplier' | 'deploy' | 'range' | 'leave' | 'archive' | 'workshop' | 'clinic';
export interface StationDef { id: string; kind: StationKind; pos: V3 }
export interface WeaponSpot { weapon: WeaponId; pos: V3; yaw: number; spareMags: number }

/** Which side of the district a point is on is decided in `district.ts`. */
export interface GroupDef { zone?: ZoneId; faction?: FactionId; squad: string; members: { tier: TierId; weapon?: WeaponId; /** Named officers are contract targets. */ name?: string }[]; /** One patrol route is chosen per member, without repeats. */ routes: V3[][] }

/** Something that can be searched. */
export interface ContainerDef { id: string; kind: ContainerKind; pos: V3 }
/** A way into the level. */
export interface EntryDef { zone?: ZoneId; id: string; name: string; text: string; pos: V3; yaw: number }
/** A way out: stay within `radius` for the countdown. */
export interface ExtractionDef { zone?: ZoneId; id: string; name: string; text: string; pos: V3; radius: number; /** What has to happen before anybody can leave here. */ needs?: ExitNeed }
/** `at` is where the player starts the machine, unlocks the gate or leaves the money. */
export type ExitNeed =
  | { kind: 'power'; at: V3; label: string; text: string }
  | { kind: 'key'; at: V3; item: ItemId; label: string; text: string }
  | { kind: 'fee'; at: V3; notes: number; label: string; text: string };
/** A wall panel that calls reinforcements. */
export interface AlarmDef { zone?: ZoneId; id: string; pos: V3; yaw: number }
/** Where reinforcements walk in. */
export interface ReinforceDef { zone?: ZoneId; id: string; pos: V3 }
/** Closes a zone until it is unlocked. `open` is how far it slides. */
export interface GateDef { id: string; locks: ZoneId; x: number; y: number; z: number; hx: number; hy: number; hz: number; yaw: number; open: V3; name: string }
/** A platform that carries the player between two floors. */
export interface LiftDef { id: string; x: number; z: number; hx: number; hz: number; low: number; high: number; /** Call buttons, one near each landing and one on the platform. */ buttons: { pos: V3; on: 'low' | 'high' | 'ride' }[] }
export interface DocSpot { zone?: ZoneId; doc: DocumentId; pos: V3; yaw: number }
/** Black box for the light bake: closes an opening towards another zone. A soft one stands for a tree top and shades the ground but not props. */
export interface CapDef { x: number; y: number; z: number; hx: number; hy: number; hz: number; soft?: boolean }
/** Where a contract can put its objective. Spots with the same `place` belong together. */
export interface PlaceDef { zone?: ZoneId; id: string; name: string; /** Reads after "at". */ at: string; centre: V3; /** Tables, shelves and floors where an item can lie. */ items: V3[]; /** Patrol for an officer and escort. */ officer?: V3[][]; /** Things to inspect when the contract is to search the place. */ records?: V3[]; /** Where a hidden transmitter can stand. Its front faces along the yaw. */ signals?: { pos: V3; yaw: number }[] }

export interface SunDef { dir: V3; color: [number, number, number]; power: number }
export interface SkyDef { zenith: [number, number, number]; horizon: [number, number, number]; ground: [number, number, number]; power: number }

export interface LevelDef {
  id: string;
  name: string;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  boxes: BoxDef[];
  props: PropDef[];
  lamps: LampDef[];
  doors: DoorDef[];
  panes: PaneDef[];
  stations: StationDef[];
  weapons: WeaponSpot[];
  groups: GroupDef[];
  spawn: { pos: V3; yaw: number };
  sun: SunDef;
  sky: SkyDef;
  fog: { color: [number, number, number]; density: number };
  /** Layers of light probes, 1.4 m apart. Taller levels need more. */
  probeLayers?: number;
  /** Nobody shoots in here. */
  safe?: boolean;
  /** Backdrop buildings around the edge. */
  skyline?: boolean;
  containers?: ContainerDef[];
  entries?: EntryDef[];
  extractions?: ExtractionDef[];
  places?: PlaceDef[];
  /** The zones of the district. Each has its own light data and is drawn only when it can be seen. */
  parts?: LevelDef[];
  /** Height of the lowest floor. */
  floor?: number;
  zone?: ZoneId;
  /** Which sun the level was made for besides the first. */
  sun2?: V3;
  alarms?: AlarmDef[];
  reinforcements?: ReinforceDef[];
  gates?: GateDef[];
  lifts?: LiftDef[];
  docs?: DocSpot[];
  /** What only the light bake sees. */
  caps?: CapDef[];
  /** Weapons are all primaries kept on tables in training. Deployments start from the carried loadout. */
  training?: boolean;
}
