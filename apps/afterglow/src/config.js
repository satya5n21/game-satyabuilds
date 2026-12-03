// World constants. One unit is one metre. The cloud sea's base sits at y = 0; islands float above it.
export const SEA_TOP = 0;
export const SEA_AMPLITUDE = 95;

// The sun sets ahead and to the left of the route (the route runs toward -Z), so the flight heads
// into the last light. Bearing is measured from +Z toward +X.
export const SUN_AZIMUTH = Math.atan2(-0.78, -0.62);
export const MOON_AZIMUTH = Math.atan2(0.62, 0.3);
export const MOON_ELEVATION = 28;

export const CAMERA = { fov: 62, near: 0.5, far: 32000 };

export const DEFAULT_SETTINGS = {
  quality: 'balanced',
  master: 0.8,
  ambience: 0.8,
  music: 0.55,
  vario: 0.5,
  sensitivity: 1,
  invertY: false,
  invertPitch: false,
  fov: 62,
  shake: true,
};

export const QUALITY = {
  low: { puffScale: 0.45, shadowSize: 1024, bloom: false, seaSegments: 160 },
  balanced: { puffScale: 0.75, shadowSize: 2048, bloom: true, seaSegments: 224 },
  high: { puffScale: 1.0, shadowSize: 2048, bloom: true, seaSegments: 288 },
};
