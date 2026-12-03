// Puts the world together: the landmarks, the islands along the route, the storm isles, the Thousand Isles,
// the pines on all of them, and the little things that move or light up (windsock, chimes, lamps, the
// radio mast light, the beacon's pulse).
import { Vector3 } from 'three';
import { smoothstep } from '../core/rng.js';
import { Forest, makeIsland } from './islands.js';
import { LANDMARKS, materials } from './landmarks.js';
import { ThousandIsles } from './field.js';
import { DECK, FIELD, PLACES, routeIslands, STORM_RADIUS } from './layout.js';

export class World {
  constructor(atmo, air, { fieldScale = 1 } = {}) {
    this.atmo = atmo;
    const M = materials(atmo);
    this.M = M;
    const forest = new Forest(atmo);
    this.objects = [];
    this.islands = [];
    this.animators = [];
    this.lamps = [];
    this.sites = {};
    const stream = (id) => air.streams.find((s) => s.id === id);

    const addIsland = (island, plant) => {
      this.islands.push(island);
      this.objects.push(island.mesh);
      if (plant) forest.plant(island, { ...plant, seed: island.mesh.id + 3 });
      return island;
    };
    const addLandmark = (lm) => {
      addIsland(lm.island, lm.forest);
      this.objects.push(lm.group);
      this.animators.push(...lm.animators);
      if (lm.lamps) this.lamps.push(...lm.lamps);
      Object.assign(this.sites, lm.sites);
      for (const e of lm.extra ?? []) addIsland(makeIsland(atmo, e, e.position), e.forest ?? (e.radius > 10 ? { pines: Math.round(e.radius / 4), bushes: 3 } : null));
      return lm;
    };

    // The outpost faces the route (-Z); the arch faces the end of the first stream so it can be flown
    // through; the shelter's open side faces the storm stream; the beacon's door faces the way in.
    this.outpost = addLandmark(LANDMARKS.outpost(atmo, M, PLACES.outpost, 0));
    this.blink = this.outpost.blink;
    const first = stream('first');
    const tEnd = first.tans[first.tans.length - 1];
    this.arch = addLandmark(LANDMARKS.arch(atmo, M, PLACES.arch, Math.atan2(tEnd.x, tEnd.z)));
    this.observatory = addLandmark(LANDMARKS.observatory(atmo, M, PLACES.observatory, 0.3));
    const gale = stream('gale');
    this.gardens = addLandmark(LANDMARKS.gardens(atmo, M, PLACES.gardens, 0.8, gale.pts[0]));
    const sp = stream('storm').pts[8];
    const toStream = sp.clone().sub(PLACES.shelter);
    this.shelter = addLandmark(LANDMARKS.shelter(atmo, M, PLACES.shelter, Math.atan2(-toStream.x, -toStream.z)));
    addIsland(this.shelter.slab, { pines: 6, bushes: 4 });
    const toWay = new Vector3(120, 0, -6380).sub(PLACES.beacon);
    this.beacon = addLandmark(LANDMARKS.beacon(atmo, M, PLACES.beacon, Math.atan2(-toWay.x, -toWay.z)));

    // Storm archipelago.
    const storm = LANDMARKS.stormIsles(atmo, M, PLACES.storm, STORM_RADIUS, PLACES.shelter, air.streams);
    for (const e of storm.extra) {
      const isl = addIsland(makeIsland(atmo, e, e.position), e.forest);
      if (e === storm.stationIsle) {
        const st = LANDMARKS.lightningStation(M, isl);
        this.objects.push(st.group);
        this.sites.fragment3 = st.top.clone().add(new Vector3(0, -30, 0));
        this.sites.station = st.top;
      }
    }

    // Islands along the route.
    for (const spec of routeIslands()) addIsland(makeIsland(atmo, spec, spec.position), spec.forest);

    // The Thousand Isles, kept clear of the beacon island and the beacon stream.
    const avoid = [{ x: PLACES.beacon.x, z: PLACES.beacon.z, r: 120 }];
    for (const p of stream('beacon').pts) avoid.push({ x: p.x, z: p.z, y: p.y, r: 80, h: 140 });
    avoid.push({ x: DECK.hole.x, z: DECK.hole.z, y: 380, r: 140, h: 120 });
    this.field = new ThousandIsles(atmo, FIELD, { avoid, forest, scale: fieldScale });
    this.objects.push(...this.field.group);

    this.objects.push(...forest.build());
    this.colliders = [
      ...this.islands.map((i) => ({ x: i.position.x, z: i.position.z, y: i.position.y + i.peak, r: i.radius, depth: i.depth, island: i })),
      ...this.field.colliders,
    ];
    this.time = 0;
  }

  setScale(px) { this.field.setScale(px); }

  /** Height of the highest island top at (x, z), or null over open air. */
  surfaceAt(x, z) {
    let best = null;
    for (const i of this.islands) {
      if (Math.abs(i.position.x - x) > i.radius * 1.3 || Math.abs(i.position.z - z) > i.radius * 1.3) continue;
      const y = i.surface(x, z);
      if (y != null && (best == null || y > best)) best = y;
    }
    return best;
  }

  /**
   * Keeps the glider out of the rock. Sinking onto an island's top lifts it back up; flying into a cliff
   * pushes it out and turns it along the face with a loss of speed. Returns the hit strength (0 = none)
   * so the camera can shake. Landing proper comes with the gameplay.
   */
  collide(flight) {
    const p = flight.position;
    let hit = 0;
    for (const c of this.colliders) {
      const dx = p.x - c.x, dz = p.z - c.z;
      if (Math.abs(dx) > c.r * 1.25 || Math.abs(dz) > c.r * 1.25) continue;
      if (p.y > c.y + 4 || p.y < c.y - c.depth) continue;
      const d = Math.hypot(dx, dz);
      const top = c.island ? c.island.surface(p.x, p.z) : (d < c.r * 0.9 ? c.y : null);
      if (top != null && p.y < top + 1.2 && p.y > top - 8) {
        // On (or just into) the top.
        p.y = top + 1.2;
        if (flight.velocity.y < 0) {
          hit = Math.max(hit, Math.min(1, -flight.velocity.y / 8));
          flight.pitch = Math.max(flight.pitch, 0.08);
          flight.speed *= 0.97;
        }
        continue;
      }
      // The body: a column narrowing from the rim to the tip.
      const u = (c.y - p.y) / c.depth;
      const radius = c.r * Math.max(0.08, 1 - Math.pow(Math.max(u, 0), 1.3)) * 0.92;
      if (u > 0 && d < radius + 1.5) {
        const nx = dx / (d || 1), nz = dz / (d || 1);
        p.x = c.x + nx * (radius + 1.6);
        p.z = c.z + nz * (radius + 1.6);
        // Turn to slide along the face, away from it.
        const fx = -Math.sin(flight.yaw), fz = -Math.cos(flight.yaw);
        const into = fx * nx + fz * nz;
        if (into < 0) {
          const tx = fx - into * nx * 1.4, tz = fz - into * nz * 1.4;
          flight.yaw = Math.atan2(-tx, -tz);
          flight.speed *= 0.75;
          hit = Math.max(hit, Math.min(1, -into * 1.2));
        }
      }
    }
    if (hit > 0) flight.updateOrientation();
    return hit;
  }

  update(dt, time) {
    for (const a of this.animators) a(dt, time);
    // Lamps come on after sunset and in the storm.
    const level = Math.min(1, smoothstep(0.3, 0.62, this.atmo.t) + this.atmo.storm * 0.6);
    for (const l of this.lamps) l.material.opacity = level * 0.85;
    this.M.lamp.color.copy(this.M.lamp.userData.base).multiplyScalar(0.04 + 0.96 * level);
    this.M.window.color.copy(this.M.window.userData.base).multiplyScalar(0.08 + 0.92 * level);
    const on = (time % 2.2) < 0.9;
    this.M.red.color.copy(this.M.red.userData.base).multiplyScalar(on ? 1 : 0.06);
    this.blink.halo.material.opacity = on ? 0.25 + level * 0.6 : 0;
    this.field.update(time, smoothstep(0.45, 0.8, this.atmo.t));
  }
}
