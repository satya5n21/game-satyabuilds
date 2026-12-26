// Puts the world together: the landmarks, the islands along the route, the storm isles, the Thousand Isles,
// the pines on all of them, and the little things that move or light up (windsock, chimes, lamps, the
// radio mast light, the beacon's pulse). Also answers the questions the pilot on foot and the landing
// glider ask: where is the ground, what is solid, where are the landing pads.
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
    this.solids = [];      // world space: { x, z, y, r } circles and { x, z, y, hw, hd, ux, uz } boxes
    this.pads = [];
    this.routeIsles = [];
    this.finale = 0;
    this.finaleIsles = 0;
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
      if (lm.solids) this.addSolids(lm.island, lm.solids);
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
        this.addSolids(isl, st.solids);
        // The third fragment hangs in the air beside the mast, to be taken on a low pass.
        this.sites.fragment3 = isl.toWorld(-14, -8).add(new Vector3(0, 22, 0));
        this.sites.station = st.top;
        this.stationIsle = isl;
      }
    }

    // Islands along the route.
    for (const spec of routeIslands()) this.routeIsles.push(addIsland(makeIsland(atmo, spec, spec.position), spec.forest));
    this.wreckIsle = this.pickHidden(PLACES.observatory, PLACES.gardens);

    this.addPad('observatory', 'the observatory', this.observatory);
    this.addPad('gardens', 'the wind gardens', this.gardens);
    this.addPad('shelter', 'the shelter', this.shelter);
    this.addPad('beacon', 'the Last Beacon', this.beacon);

    // The Thousand Isles, kept clear of the beacon island and the beacon stream.
    const avoid = [{ x: PLACES.beacon.x, z: PLACES.beacon.z, r: 120 }];
    for (const p of stream('beacon').pts) avoid.push({ x: p.x, z: p.z, y: p.y, r: 80, h: 140 });
    avoid.push({ x: DECK.hole.x, z: DECK.hole.z, y: 380, r: 140, h: 120 });
    this.field = new ThousandIsles(atmo, FIELD, { avoid, forest, scale: fieldScale });
    this.objects.push(...this.field.group);

    this.objects.push(...forest.build());
    // Tree trunks, bucketed for the pilot on foot.
    this.trees = new Map();
    for (const t of forest.pines) {
      const k = `${Math.floor(t.p.x / 16)},${Math.floor(t.p.z / 16)}`;
      if (!this.trees.has(k)) this.trees.set(k, []);
      this.trees.get(k).push({ x: t.p.x, z: t.p.z, y: t.p.y, h: 6, r: 0.45 + t.h * 0.02, tree: t.h, spread: t.w });
    }
    this.colliders = [
      ...this.islands.map((i) => ({ x: i.position.x, z: i.position.z, y: i.position.y + i.peak, r: i.radius, depth: i.depth, island: i })),
      ...this.field.colliders,
    ];
    this.time = 0;
  }

  setScale(px) { this.field.setScale(px); }

  /** Island-local solids to world space. */
  addSolids(island, list) {
    const cos = Math.cos(island.rotation), sin = Math.sin(island.rotation);
    const y = island.position.y + island.peak;
    for (const s of list) {
      const [lx, lz] = s.c;
      const x = island.position.x + lx * cos + lz * sin, z = island.position.z - lx * sin + lz * cos;
      if (s.r != null) this.solids.push({ x, z, y, r: s.r });
      else {
        const rot = island.rotation + (s.rot ?? 0);
        this.solids.push({ x, z, y, hw: s.hw, hd: s.hd, ux: Math.cos(rot), uz: -Math.sin(rot) });
      }
    }
  }

  /** A landing pad: where to touch down, where the roll ends, which way you roll. */
  addPad(name, label, lm) {
    const { island } = lm;
    const p = lm.pad;
    const cos = Math.cos(island.rotation), sin = Math.sin(island.rotation);
    const dir = new Vector3(p.dir[0] * cos + p.dir[1] * sin, 0, -p.dir[0] * sin + p.dir[1] * cos).normalize();
    this.pads.push({
      name, label, island, dir,
      stop: island.toWorld(p.x, p.z),
      touch: island.toWorld(p.x - p.dir[0] * 12, p.z - p.dir[1] * 12),
    });
  }

  /** A route island off to the side between two places, for a hidden find. */
  pickHidden(a, b) {
    const mid = a.clone().lerp(b, 0.5);
    const abx = b.x - a.x, abz = b.z - a.z, len = Math.hypot(abx, abz);
    let best = null, bestD = Infinity;
    for (const i of this.routeIsles) {
      if (i.radius < 16 || i.kind === 'rock') continue;
      const off = Math.abs(((i.position.x - a.x) * abz - (i.position.z - a.z) * abx) / len);
      if (off < 200 || off > 900) continue;
      const d = Math.hypot(i.position.x - mid.x, i.position.z - mid.z);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  /** The highest island top at (x, z) that is no higher than maxY, with its island; null over open air. */
  groundAt(x, z, maxY = Infinity) {
    let best = null, island = null;
    for (const i of this.islands) {
      if (Math.abs(i.position.x - x) > i.radius * 1.3 || Math.abs(i.position.z - z) > i.radius * 1.3) continue;
      const y = i.surface(x, z);
      if (y != null && y <= maxY && (best == null || y > best)) { best = y; island = i; }
    }
    return best == null ? null : { y: best, island };
  }

  /** Tree trunks near (x, z). */
  treesNear(x, z, out = []) {
    out.length = 0;
    const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const list = this.trees.get(`${cx + i},${cz + j}`);
        if (list) out.push(...list);
      }
    }
    return out;
  }

  /** The finale: the beacon burns (k) and the isles light up (isles), each 0..1. */
  setFinale(k, isles = k, ring = null) {
    this.finale = k;
    this.finaleIsles = isles;
    this.finaleRing = ring;
  }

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
    const level = Math.max(this.finale, Math.min(1, smoothstep(0.3, 0.62, this.atmo.t) + this.atmo.storm * 0.6));
    for (const l of this.lamps) l.material.opacity = level * 0.85;
    this.M.lamp.color.copy(this.M.lamp.userData.base).multiplyScalar(0.04 + 0.96 * level);
    this.M.window.color.copy(this.M.window.userData.base).multiplyScalar(0.08 + 0.92 * level);
    const on = (time % 2.2) < 0.9;
    this.M.red.color.copy(this.M.red.userData.base).multiplyScalar(on ? 1 : 0.06);
    this.blink.halo.material.opacity = on ? 0.25 + level * 0.6 : 0;
    this.field.update(time, Math.max(smoothstep(0.45, 0.8, this.atmo.t), this.finaleRing ? 0 : this.finaleIsles * 1.6), this.finaleRing);
    this.beacon.setLit(this.finale);
  }
}
