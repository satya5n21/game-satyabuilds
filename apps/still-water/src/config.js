// World constants. One grid cell is one metre; the water surface is a single plane at WATER.
export const WATER = 0;
export const DRY = 0.05;
export const SHALLOW = -0.25;
export const STEP = -0.8;
export const DEEP = -1.9;

export const MAP_W = 150;
export const MAP_H = 120;

export const EYE_HEIGHT = 1.62;

export const ZONES = {
  1: { key: 'shallows', name: 'The Shallows', sub: 'warm water, ankle deep', reverb: 'medium' },
  2: { key: 'halls', name: 'The Tiled Halls', sub: 'the tiles go on', reverb: 'small' },
  3: { key: 'atrium', name: 'Sunset Atrium', sub: 'the light comes from somewhere', reverb: 'huge' },
  4: { key: 'lounge', name: 'The Lounge', sub: 'someone left the cushions warm', reverb: 'small' },
  5: { key: 'littlepool', name: 'The Little Pool', sub: 'deeper than it looks', reverb: 'medium' },
  6: { key: 'steam', name: 'The Steam Nook', sub: 'breathe in', reverb: 'small' },
  7: { key: 'alcove', name: 'A Quiet Alcove', sub: 'nobody comes here', reverb: 'small' },
};

export const DUCKS = [
  { id: 'sunny', name: 'Sunny' },
  { id: 'corner', name: 'Pebble' },
  { id: 'diver', name: 'The Diver' },
  { id: 'lounge', name: 'Marigold' },
  { id: 'littlepool', name: 'Captain Bubbles' },
  { id: 'steam', name: 'Mister Misty' },
  { id: 'alcove', name: 'Dot' },
  { id: 'island', name: 'Sir Floats-a-Lot' },
  { id: 'fountain', name: 'Splash' },
  { id: 'professor', name: 'Professor Quack' },
];

// Colours are linear RGB. "panel" colours go above 1 so emissive surfaces bloom.
export const PRESETS = {
  morning: {
    lamp: [1.0, 0.96, 0.9],
    lampPanel: [3.0, 2.95, 2.8],
    sky: [1.0, 0.97, 0.9],
    skyPanel: [3.2, 3.15, 3.0],
    beam: [1.0, 0.98, 0.92],
    beamIntensity: 0.55,
    hemiSky: [1.0, 0.98, 0.95],
    hemiGround: [0.72, 0.7, 0.64],
    hemi: 0.5,
    fog: [0.87, 0.9, 0.89],
    fogDensity: 0.014,
    shallow: [0.46, 0.82, 0.82],
    deep: [0.1, 0.52, 0.6],
    reflTint: [0.95, 0.95, 0.93],
    caustic: [1.0, 1.0, 0.96],
    stripe: [0.42, 0.76, 0.76],
    waterTint: [0.6, 0.9, 0.9],
    poolLight: [0.8, 1.6, 1.7],
    glow: [0, 0, 0],
    night: 0,
    dust: [1.0, 0.98, 0.92],
    exposure: 0.82,
    envIntensity: 0.5,
  },
  golden: {
    lamp: [1.0, 0.72, 0.45],
    lampPanel: [3.2, 2.7, 2.0],
    sky: [1.0, 0.58, 0.28],
    skyPanel: [2.2, 1.0, 0.35],
    beam: [1.0, 0.6, 0.3],
    beamIntensity: 1.0,
    hemiSky: [1.0, 0.85, 0.66],
    hemiGround: [0.78, 0.62, 0.48],
    hemi: 0.5,
    fog: [0.96, 0.82, 0.66],
    fogDensity: 0.015,
    shallow: [0.45, 0.8, 0.76],
    deep: [0.08, 0.46, 0.54],
    reflTint: [1.0, 0.9, 0.78],
    caustic: [1.0, 0.88, 0.7],
    stripe: [0.36, 0.7, 0.7],
    waterTint: [0.6, 0.88, 0.86],
    poolLight: [1.0, 1.6, 1.6],
    glow: [0, 0, 0],
    night: 0,
    dust: [1.0, 0.85, 0.6],
    exposure: 0.82,
    envIntensity: 0.45,
  },
  night: {
    lamp: [0.5, 0.48, 0.58],
    lampPanel: [1.1, 1.05, 1.25],
    sky: [0.22, 0.3, 0.55],
    skyPanel: [0.45, 0.6, 1.2],
    beam: [0.45, 0.6, 1.0],
    beamIntensity: 0.35,
    hemiSky: [0.32, 0.36, 0.5],
    hemiGround: [0.08, 0.22, 0.3],
    hemi: 0.3,
    fog: [0.05, 0.08, 0.13],
    fogDensity: 0.02,
    shallow: [0.1, 0.5, 0.62],
    deep: [0.02, 0.2, 0.38],
    reflTint: [0.35, 0.42, 0.6],
    caustic: [0.4, 0.72, 0.92],
    stripe: [0.3, 0.6, 0.75],
    waterTint: [0.55, 0.88, 0.98],
    poolLight: [1.2, 3.4, 4.0],
    glow: [0.03, 0.18, 0.26],
    night: 1,
    dust: [0.6, 0.85, 1.0],
    exposure: 1.0,
    envIntensity: 0.15,
  },
};

export const DEFAULT_SETTINGS = {
  light: 'golden',
  cozy: false,
  headBob: true,
  invertY: false,
  fov: 74,
  sensitivity: 1,
  master: 0.8,
  ambience: 0.8,
  music: 0.45,
  quality: 'balanced',
};
