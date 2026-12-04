// The weather conductor. Two numbers follow the glider through the world:
//   sky time   how far along the route you have come (never backward), eased slowly, so a run goes from
//              golden hour at the outpost to night at the beacon without anything ever popping
//   storm      how close you are to the archipelago, eased over a few seconds: it builds as the gale
//              stream carries you in and clears as you come out above the reveal deck
// and they drive the atmosphere, the turbulence, the downdrafts, the rain, the rain shafts and the
// lightning. Under the shelter's overhang the rain stops reaching you and the wind drops.
import { Color, Vector3 } from 'three';
import { clamp, lerp, smoothstep } from '../core/rng.js';
import { PLACES, STORM_RADIUS } from '../world/layout.js';
import { Rain } from './rain.js';
import { Lightning } from './lightning.js';
import { Curtains } from './curtains.js';

// Sky time at each place along the route (see the mission table in PLAN.md).
const ROUTE = [
  [PLACES.outpost, 0.02], [PLACES.arch, 0.16], [PLACES.observatory, 0.34], [PLACES.gardens, 0.48],
  [PLACES.storm, 0.62], [PLACES.reveal, 0.76], [PLACES.beacon, 0.9],
];

export function routeSkyT(pos) {
  let best = Infinity, value = ROUTE[0][1];
  for (let i = 0; i < ROUTE.length - 1; i++) {
    const [a, ka] = ROUTE[i], [b, kb] = ROUTE[i + 1];
    const abx = b.x - a.x, abz = b.z - a.z;
    const t = clamp(((pos.x - a.x) * abx + (pos.z - a.z) * abz) / (abx * abx + abz * abz), 0, 1);
    const d = Math.hypot(a.x + abx * t - pos.x, a.z + abz * t - pos.z);
    if (d < best) { best = d; value = lerp(ka, kb, t); }
  }
  return value;
}

export class Weather {
  constructor({ atmo, air, world, glowSprite, quality = {} }) {
    this.atmo = atmo;
    this.air = air;
    this.world = world;
    this.centre = PLACES.storm;
    this.skyTarget = atmo.t;
    this.weight = atmo.storm;
    this.shelter = 0;
    this.time = 0;

    const slab = world.shelter.slab;
    this.shelterZone = { x: slab.position.x, z: slab.position.z, r: slab.radius * 0.85, top: slab.position.y - 2, bottom: world.shelter.island.position.y - 10 };

    this.rain = new Rain({ count: quality.rain ?? 9000 });
    this.rain.setShelter(this.shelterZone.x, this.shelterZone.z, this.shelterZone.r, this.shelterZone.top);

    // Lightning zones across the storm stream, alternating sides so the stream threads between them.
    const s = air.streams.find((st) => st.id === 'storm');
    const zones = [0.2, 0.42, 0.6, 0.78].map((f, i) => {
      const k = Math.round(f * (s.pts.length - 1));
      const p = s.pts[k], tan = s.tans[k];
      const side = new Vector3(-tan.z, 0, tan.x).normalize().multiplyScalar(i % 2 ? 55 : -55);
      return { x: p.x + side.x, z: p.z + side.z, radius: 105 };
    });
    this.lightning = new Lightning({ zones, station: world.sites.station, glowSprite });
    this.curtains = new Curtains(air.downdrafts);
    this.group = [this.rain.mesh, ...this.lightning.group, ...this.curtains.group];

    this._rainColor = new Color();
    this._curtainColor = new Color();
    this._wind = new Vector3();
    this.hold = false;
    this.omen = 0;
    this.omenTime = -1;
  }

  /** Foreshadowing, long before the archipelago: the sky darkens for a few seconds, a few drops fall
   * and lightning flickers far off toward the storm. */
  foreshadow() {
    this.omenTime = 0;
    this.lightning.ambientTimer = 3.5;
  }

  /** Jumps the sky and the storm straight to what they would be at pos (spawns and teleports). */
  snap(pos, manual = {}) {
    if (!manual.t) { this.skyTarget = routeSkyT(pos); this.atmo.t = this.skyTarget; }
    if (!manual.storm) {
      const d = Math.hypot(pos.x - this.centre.x, pos.z - this.centre.z);
      this.weight = smoothstep(STORM_RADIUS * 1.32, STORM_RADIUS * 0.62, d);
      this.atmo.storm = this.weight;
    }
  }

  /** How far under the shelter's overhang a point is, 0..1. */
  shelterAt(p) {
    const z = this.shelterZone;
    if (p.y > z.top || p.y < z.bottom) return 0;
    return smoothstep(z.r, z.r * 0.6, Math.hypot(p.x - z.x, p.z - z.z));
  }

  /** For tests and the check camera: a bolt in view, held still. */
  showcase(from, to) {
    this.lightning.strike(from, to, 1);
    this.hold = true;
  }

  /**
   * pos: the glider; camera: for the rain; manual: { t, storm } when the sky or the storm is set by
   * hand (debug sliders, URL, the check cameras); wind: the air the glider is in. Returns { jolt } when a
   * strike catches the glider.
   */
  update(dt, pos, camera, manual = {}, wind = this._wind) {
    this.time += dt;
    const atmo = this.atmo;

    if (!manual.t) {
      this.skyTarget = Math.max(this.skyTarget, routeSkyT(pos));
      atmo.t += (this.skyTarget - atmo.t) * (1 - Math.exp(-dt / 10));
    } else {
      this.skyTarget = atmo.t;
    }

    const d = Math.hypot(pos.x - this.centre.x, pos.z - this.centre.z);
    if (this.omenTime >= 0) {
      this.omenTime += dt;
      const t = this.omenTime;
      this.omen = 0.34 * smoothstep(0, 3, t) * (1 - smoothstep(10, 16, t));
      if (t > 16) { this.omenTime = -1; this.omen = 0; }
    }
    const target = Math.max(this.omen, smoothstep(STORM_RADIUS * 1.32, STORM_RADIUS * 0.62, d));
    if (!manual.storm) {
      this.weight += (target - this.weight) * (1 - Math.exp(-dt / 3.5));
      atmo.storm = this.weight;
    } else {
      this.weight = atmo.storm;
    }
    const w = this.weight;
    this.shelter = Math.max(this.shelterAt(pos), this.shelterAt(camera.position) * 0.6);

    // The air: turbulence and downdrafts only blow in the storm, and hardly at all under the overhang.
    if (this.air.storm) this.air.storm.strength = w * (1 - this.shelter * 0.9);
    for (const dd of this.air.downdrafts) dd.active = smoothstep(0.25, 0.7, w);

    // Lightning and the sky flash.
    let jolt = 0;
    if (this.hold) {
      this.lightning.material.uniforms.uIntensity.value = 2.2;
      this.lightning.strikeGlow.material.opacity = 0.9;
      atmo.flash = 0.18;
    } else {
      const surface = (x, z) => this.world.surfaceAt(x, z);
      const l = this.lightning.update(dt, w, pos, this.centre, surface);
      jolt = l.jolt;
      atmo.flash = Math.max(atmo.flash - dt * 3.2, l.flash);
    }

    // Rain and shafts take the storm's own colours: pale where lit, dark slate in the shafts.
    const p = atmo.p;
    this._rainColor.copy(p.fogAway).lerp(p.cloudLit, 0.45).multiplyScalar(1.25).addScalar(atmo.flash * 0.5);
    // The shafts read as denser, darker air: the fog colour pulled toward the cloud shadow.
    this._curtainColor.copy(p.fogAway).lerp(p.cloudShade, 0.5);
    const downdraft = this.air.info.downdraft; // sampled by the flight model this frame
    const rainAmount = Math.pow(w, 1.3) * (0.65 + 0.45 * downdraft);
    this.rain.update(dt, camera, rainAmount, wind, this._rainColor);
    this.curtains.update(this.time, w, this._curtainColor, atmo.flash);
    return { jolt };
  }
}
