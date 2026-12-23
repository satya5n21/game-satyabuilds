import type { V3 } from '../core/math.ts';
import type { MaterialId, SurfaceId } from '../data/surfaces.ts';
import type { TierId } from '../data/enemies.ts';
import type { WeaponId } from '../data/weapons.ts';
import type { ContainerKind } from '../data/loot.ts';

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
  | 'duffel' | 'safe' | 'register' | 'fridge' | 'toolChest' | 'dresser' | 'bed' | 'sofa' | 'stove' | 'bath' | 'bus' | 'trafficLight' | 'bench' | 'planter' | 'awning' | 'counter' | 'rack'
  | 'ramp' | 'flare' | 'mapTable' | 'phone' | 'stash' | 'acUnit' | 'waterTank' | 'bollard' | 'tent' | 'hatch' | 'blastDoor' | 'corkboard' | 'pillarSign' | 'tree' | 'ambulance';

export interface PropDef { kind: PropKind; x: number; y: number; z: number; yaw: number; seed: number; size?: number; text?: string; /** Width, height and length, for props without a fixed size. */ dims?: [number, number, number] }

/** Static lamp, baked into the light data. */
export interface LampDef { pos: V3; color: [number, number, number]; power: number; radius: number; dir?: V3; cone?: number; cookie?: boolean }

export interface DoorDef { id: string; hinge: V3; width: number; height: number; yaw: number; swing: number; mat: 'wood' | 'steel'; open: boolean }
export interface PaneDef { id: string; x: number; y: number; z: number; hx: number; hy: number; yaw: number }

export type StationKind = 'ammo' | 'medical' | 'armour' | 'board' | 'missions' | 'stash' | 'supplier' | 'deploy' | 'range' | 'leave';
export interface StationDef { id: string; kind: StationKind; pos: V3 }
export interface WeaponSpot { weapon: WeaponId; pos: V3; yaw: number; spareMags: number }

export interface GroupDef { squad: string; members: { tier: TierId; weapon?: WeaponId; /** Named officers are contract targets. */ name?: string }[]; /** One patrol route is chosen per member, without repeats. */ routes: V3[][] }

/** Something that can be searched. */
export interface ContainerDef { id: string; kind: ContainerKind; pos: V3 }
/** A way into the level. */
export interface EntryDef { id: string; name: string; text: string; pos: V3; yaw: number }
/** A way out: stay within `radius` for the countdown. */
export interface ExtractionDef { id: string; name: string; text: string; pos: V3; radius: number }
/** Where a contract can put its objective. Spots with the same `place` belong together. */
export interface PlaceDef { id: string; name: string; /** Reads after "at". */ at: string; centre: V3; /** Tables, shelves and floors where an item can lie. */ items: V3[]; /** Patrol for an officer and escort. */ officer?: V3[][] }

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
  /** Weapons are all primaries kept on tables in training. Deployments start from the carried loadout. */
  training?: boolean;
}
