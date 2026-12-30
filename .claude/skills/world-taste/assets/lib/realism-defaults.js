// Shared defaults for createRockMaterial() in realism-webgl.js and realism-webgpu.js. MIT.
import { Vector3 } from 'three';

export const ROCK = {
  scale: 9,                    // metres one tile of detail covers: about a fifth of a cliff's height, 2-3 for boulders
  bump: 0.9,
  light: 0x96928c, dark: 0x3a3a3d, warm: 0x8a7e72,
  sunDir: new Vector3(0.4, 0.5, 0.4),        // toward the sun: moss keeps to the other side
  snow: null, snowColor: 0xe4ebf5,           // { line: metres, soft: metres, steep: 0..1 (higher = only on flatter ground) }
  moss: null, mossColor: 0x4f6a25,           // { amount: 0..1, top: metres }
  wet: null,                                 // { line: water level, height: metres the damp climbs }
};
