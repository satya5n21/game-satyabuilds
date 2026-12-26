// The five places of the journey, built from simple shapes on generated islands, sized against the 13 m
// glider so each reads from the air: a hangar and launch rail, a natural arch to fly through, a domed
// observatory on a pillar, a garden of arches, spiral rocks and chimes, a storm-dark archipelago with a
// lightning-rod station and a shelter, and the beacon tower.
import {
  AdditiveBlending, BoxGeometry, BufferAttribute, CanvasTexture, CatmullRomCurve3, CircleGeometry, Color, ConeGeometry,
  CylinderGeometry,
  DoubleSide, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, RingGeometry,
  SphereGeometry, Sprite, SpriteMaterial, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three';
import { mulberry32, range, smoothstep } from '../core/rng.js';
import { makeIsland, noise3, PALETTE } from './islands.js';

// --- materials ---------------------------------------------------------------------------------------------

function materials(atmo) {
  const std = (o) => atmo.patch(new MeshStandardMaterial(o));
  const glow = (r, g, b) => {
    const m = atmo.patch(new MeshBasicMaterial({ color: new Color(r, g, b) }));
    m.userData.base = new Color(r, g, b);
    return m;
  };
  return {
    stone: std({ color: 0xa79b89, roughness: 0.9 }),
    stoneDark: std({ color: 0x6f675e, roughness: 0.9 }),
    metal: std({ color: 0x86837b, roughness: 0.5, metalness: 0.55 }),
    rust: std({ color: 0x7a5a45, roughness: 0.75, metalness: 0.35 }),
    patina: std({ color: 0x5e8174, roughness: 0.55, metalness: 0.35, side: DoubleSide }),
    copper: std({ color: 0xa8653d, roughness: 0.4, metalness: 0.7 }),
    wood: std({ color: 0x6b5341, roughness: 0.88 }),
    woodDark: std({ color: 0x4a3a2e, roughness: 0.9 }),
    dark: std({ color: 0x1d1c1d, roughness: 0.95 }),
    concrete: std({ color: 0x8f8a82, roughness: 0.95 }),
    corrugated: std({ color: 0x9a978e, roughness: 0.48, metalness: 0.5, side: DoubleSide }),
    mirror: std({ color: 0xc9ccd2, roughness: 0.12, metalness: 0.95 }),
    brass: std({ color: 0xc0974f, roughness: 0.35, metalness: 0.85 }),
    rock: std({ vertexColors: true, roughness: 0.93 }),
    sock: std({ vertexColors: true, roughness: 0.8, side: DoubleSide }),
    glass: atmo.patch(new MeshPhysicalMaterial({ color: 0xffe7c4, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.35, emissive: 0x4a3010, emissiveIntensity: 0.6 })),
    lamp: glow(5.5, 3.4, 1.5),
    red: glow(7, 0.4, 0.25),
    window: glow(2.6, 1.6, 0.7),
    core: glow(9, 6.5, 3.4),
    socket: glow(0.5, 0.32, 0.12),
  };
}

const mesh = (geo, mat, x = 0, y = 0, z = 0, cast = true) => {
  const m = new Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = true;
  return m;
};

// Rock coloured by noise, for arches, pillars and slabs built from tubes.
function rockify(geo, seed, palette = 'normal', amp = 1.2) {
  const P = PALETTE[palette];
  const p = geo.attributes.position, n = geo.attributes.normal;
  const col = new Float32Array(p.count * 3);
  const c = new Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const d = (noise3(x * 0.09, y * 0.09, z * 0.09, seed) - 0.5) * 2 * amp + (noise3(x * 0.3, y * 0.05, z * 0.3, seed + 1) - 0.5) * amp;
    p.setXYZ(i, x + n.getX(i) * d, y + n.getY(i) * d, z + n.getZ(i) * d);
    const band = noise3(0, y * 0.12, 0, seed + 2);
    c.copy(P.rock[0]).lerp(P.rock[1], smoothstep(0.3, 0.8, band)).lerp(P.rock[2], smoothstep(0.62, 0.9, noise3(x * 0.2, y * 0.04, z * 0.2, seed + 3)) * 0.8);
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

// A natural arch: a thick noisy tube along a curve that rises from two feet.
function archGeometry(span, height, thickness, seed, palette) {
  const h = span / 2;
  const pts = [
    new Vector3(-h * 1.02, -thickness * 1.5, 0), new Vector3(-h, height * 0.35, 0), new Vector3(-h * 0.78, height * 0.75, 0),
    new Vector3(-h * 0.4, height * 0.97, 0), new Vector3(0, height, 0), new Vector3(h * 0.4, height * 0.97, 0),
    new Vector3(h * 0.78, height * 0.75, 0), new Vector3(h, height * 0.35, 0), new Vector3(h * 1.02, -thickness * 1.5, 0),
  ];
  const curve = new CatmullRomCurve3(pts);
  const geo = new TubeGeometry(curve, 72, thickness, 14, false);
  // Thicker feet, thinner crown.
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = Math.floor(i / 15) / 72;
    const k = 1 + 0.55 * Math.pow(Math.abs(t * 2 - 1), 3);
    const c = curve.getPointAt(Math.min(1, t));
    p.setXYZ(i, c.x + (p.getX(i) - c.x) * k, c.y + (p.getY(i) - c.y) * k, c.z + (p.getZ(i) - c.z) * k * 1.25);
  }
  geo.computeVertexNormals();
  return rockify(geo, seed, palette, thickness * 0.16);
}

// A rough rock column, for supports and spires on top of islands.
function columnGeometry(height, r0, r1, seed, palette) {
  const geo = new CylinderGeometry(r1, r0, height, 16, Math.max(4, Math.round(height / 3)));
  geo.translate(0, height / 2, 0);
  return rockify(geo, seed, palette, (r0 + r1) * 0.09);
}

// A spiral rock: stacked slabs, each turned a little more than the last.
function spiralRock(group, mats, x, z, y, height, seed) {
  const rand = mulberry32(seed);
  const n = Math.round(height / 2.6);
  let yy = y;
  const turn = range(rand, 0.18, 0.3) * (rand() < 0.5 ? -1 : 1);
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const w = (4.2 - t * 2.2) * range(rand, 0.9, 1.1);
    const geo = rockify(new BoxGeometry(w, 2.9, w * 0.62, 2, 2, 2), seed + i, 'pale', 0.25);
    const m = mesh(geo, mats.rock, x + Math.sin(t * 5) * 0.8, yy + 1.4, z);
    m.rotation.y = i * turn;
    m.rotation.z = (rand() - 0.5) * 0.06;
    group.add(m);
    yy += 2.6;
  }
}

// A light lattice mast with crossbars.
function latticeMast(height, base, top, mat) {
  const g = new Group();
  const legs = [0, 1, 2].map((i) => (i / 3) * Math.PI * 2);
  const at = (a, y) => {
    const r = base + (top - base) * (y / height);
    return new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  };
  const strut = (a, b, r) => {
    const d = b.clone().sub(a);
    const m = new Mesh(new CylinderGeometry(r, r, d.length(), 4), mat);
    m.position.copy(a).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), d.normalize());
    m.castShadow = true;
    g.add(m);
  };
  for (const a of legs) strut(at(a, 0), at(a, height), 0.12);
  for (let y = 0; y < height - 0.1; y += 3.2) {
    for (let i = 0; i < 3; i++) {
      strut(at(legs[i], y), at(legs[(i + 1) % 3], y), 0.05);
      strut(at(legs[i], y), at(legs[(i + 1) % 3], Math.min(height, y + 3.2)), 0.04);
    }
  }
  return g;
}

// A warm glow billboard (lamps far away, the beacon). Additive, not fogged: lights cut through haze.
let glowTexture = null;
function glowSprite(color, size, opacity = 1) {
  if (!glowTexture) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.12, 'rgba(255,255,255,0.55)');
    grd.addColorStop(0.4, 'rgba(255,255,255,0.12)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    glowTexture = new CanvasTexture(c);
  }
  const s = new Sprite(new SpriteMaterial({ map: glowTexture, color, blending: AdditiveBlending, depthWrite: false, transparent: true, fog: false, opacity }));
  s.scale.setScalar(size);
  s.renderOrder = 30;
  return s;
}

// Places a landmark group on its island: same origin and rotation, so props use island-local coordinates.
function onIsland(island) {
  const g = new Group();
  g.position.copy(island.position);
  g.rotation.y = island.rotation;
  const y = (x, z) => island.topY(x, z);
  return { g, y };
}

// --- the outpost -------------------------------------------------------------------------------------------

function outpost(atmo, M, place, yaw) {
  const island = makeIsland(atmo, { radius: 74, seed: 3, kind: 'plateau', rotation: yaw, alignTop: true }, place);
  const { g, y } = onIsland(island);
  const animators = [];

  // Hangar: a corrugated half-barrel open at the front (-Z), on a concrete apron.
  const hz = 26, hx = 6;
  const gy = Math.max(y(hx, hz - 12), y(hx, hz + 12), y(hx, hz)) - 0.2;
  const roofGeo = new CylinderGeometry(9.5, 9.5, 26, 96, 1, true, 0, Math.PI);
  const rp = roofGeo.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const a = Math.atan2(rp.getX(i), rp.getZ(i));
    const k = 1 + Math.sin(a * 70) * 0.006;
    rp.setXYZ(i, rp.getX(i) * k, rp.getY(i), rp.getZ(i) * k);
  }
  roofGeo.computeVertexNormals();
  roofGeo.rotateZ(Math.PI / 2).rotateY(Math.PI / 2);
  g.add(mesh(roofGeo, M.corrugated, hx, gy, hz));
  g.add(mesh(new CircleGeometry(9.4, 32, 0, Math.PI), M.rust, hx, gy, hz + 12.9));
  g.add(mesh(new BoxGeometry(11, 6.5, 24), M.dark, hx, gy + 3.2, hz + 0.6, false));
  g.add(mesh(new BoxGeometry(24, 0.6, 50), M.concrete, hx, gy - 0.2, hz - 12));

  // Launch rail: a timber deck on trestles that runs off the edge of the island toward the route.
  const railY = gy + 1.3;
  const railStart = hz - 14, railEnd = -102;
  const railLen = railStart - railEnd;
  g.add(mesh(new BoxGeometry(2.2, 0.45, railLen), M.wood, hx, railY, (railStart + railEnd) / 2));
  for (const sx of [-0.7, 0.7]) g.add(mesh(new BoxGeometry(0.16, 0.2, railLen), M.metal, hx + sx, railY + 0.32, (railStart + railEnd) / 2));
  for (let z = railStart - 4; z > railEnd + 2; z -= 9) {
    const ground = y(hx, z);
    const onIsle = island.rim(Math.atan2(z, hx)) * 0.97 > Math.hypot(hx, z);
    const legH = onIsle ? railY - ground + 0.3 : 6;
    for (const sx of [-1, 1]) g.add(mesh(new BoxGeometry(0.35, legH, 0.35), M.woodDark, hx + sx, railY - legH / 2, z));
    if (!onIsle) {
      // Cantilever braces back toward the cliff.
      const brace = mesh(new BoxGeometry(0.3, 0.3, 14), M.woodDark, hx, railY - 4, z + 6);
      brace.rotation.x = -0.45;
      g.add(brace);
    }
  }
  // Lamp posts along the rail, set wide so the glider's wings pass between them on the launch run.
  const lamps = [];
  const posts = [];
  for (let z = railStart - 6; z > -60; z -= 14) {
    for (const sx of [-7.6, 7.6]) {
      posts.push({ c: [hx + sx, z], r: 0.2 });
      const base = Math.max(y(hx + sx, z), railY - 6);
      g.add(mesh(new CylinderGeometry(0.09, 0.12, railY + 3.4 - base, 6), M.metal, hx + sx, (railY + 3.4 + base) / 2, z));
      const bulb = mesh(new SphereGeometry(0.28, 10, 8), M.lamp, hx + sx, railY + 3.5, z, false);
      g.add(bulb);
      const halo = glowSprite(0xffc27a, 7, 0.0);
      halo.position.set(hx + sx, railY + 3.5, z);
      g.add(halo);
      lamps.push(halo);
    }
  }

  // Windsock.
  const wx = -20, wz = -18, wy = y(wx, wz);
  g.add(mesh(new CylinderGeometry(0.1, 0.14, 8, 6), M.metal, wx, wy + 4, wz));
  const sockGeo = new CylinderGeometry(0.75, 0.35, 4, 16, 8, true).rotateZ(-Math.PI / 2).translate(2, 0, 0);
  const sp = sockGeo.attributes.position;
  const sc = new Float32Array(sp.count * 3);
  for (let i = 0; i < sp.count; i++) {
    const band = Math.floor(sp.getX(i) / 0.8) % 2;
    const c = band ? new Color(0xe9e2d6) : new Color(0xd2552c);
    sc.set([c.r, c.g, c.b], i * 3);
  }
  sockGeo.setAttribute('color', new BufferAttribute(sc, 3));
  const sock = mesh(sockGeo, M.sock, wx, wy + 7.6, wz);
  g.add(sock);
  animators.push((dt, time) => {
    sock.rotation.y = 2.4 + Math.sin(time * 0.7) * 0.18 + Math.sin(time * 2.3) * 0.05;
    sock.rotation.z = -0.12 + Math.sin(time * 3.1) * 0.04;
  });

  // Radio mast with a blinking red light.
  const mx = -28, mz = 12, my = y(mx, mz);
  const mast = latticeMast(34, 1.6, 0.35, M.metal);
  mast.position.set(mx, my, mz);
  g.add(mast);
  const red = mesh(new SphereGeometry(0.4, 10, 8), M.red, mx, my + 34.4, mz, false);
  g.add(red);
  const redHalo = glowSprite(0xff4a30, 9, 0);
  redHalo.position.copy(red.position);
  g.add(redHalo);

  // A cabin with a lit window.
  const cx = -14, cz = 30, cy = y(cx, cz);
  g.add(mesh(new BoxGeometry(8, 4, 6.5), M.wood, cx, cy + 2, cz));
  for (const s of [-1, 1]) {
    const roof = mesh(new BoxGeometry(9, 0.35, 4.2), M.woodDark, cx, cy + 5, cz + s * 1.75);
    roof.rotation.x = s * 0.55;
    g.add(roof);
  }
  g.add(mesh(new BoxGeometry(1.6, 1.1, 0.1), M.window, cx + 1.8, cy + 2.4, cz - 3.3, false));
  g.add(mesh(new BoxGeometry(1.1, 2.3, 0.1), M.woodDark, cx - 1.8, cy + 1.15, cz - 3.3, false));

  const launch = new Vector3(hx, railY + 1.6, railStart - 4).applyAxisAngle(new Vector3(0, 1, 0), yaw).add(island.position);
  const L = (x, yy, z) => new Vector3(x, yy, z).applyAxisAngle(new Vector3(0, 1, 0), yaw).add(island.position);
  return {
    island, group: g, animators,
    lamps: [...lamps], blink: { halo: redHalo, mesh: red },
    sites: {
      outpost: L(hx, gy + 0.5, hz - 22), launch,
      // The rail's top surface at the glider's start and at the far end.
      railStart: L(hx, railY + 0.225, railStart - 4), railEnd: L(hx, railY + 0.225, railEnd),
      wake: island.toWorld(-8, 2), radio: island.toWorld(cx - 1.8, cz - 5), bench: island.toWorld(18.5, 12),
    },
    // What a pilot on foot cannot walk through (island-local).
    solids: [
      { c: [hx, hz], hw: 9.8, hd: 13.3 }, { c: [cx, cz], hw: 4.1, hd: 3.4 }, { c: [mx, mz], r: 1.9 }, { c: [wx, wz], r: 0.3 },
      { c: [hx, (railStart + railEnd) / 2], hw: 1.2, hd: railLen / 2 }, ...posts,
    ],
    forest: {
      pines: 46, bushes: 28,
      keepOut: [{ x: hx, z: hz - 12, r: 20 }, { x: mx, z: mz, r: 4 }, { x: cx, z: cz, r: 7 }, { x: wx, z: wz, r: 3 },
        ...Array.from({ length: 10 }, (_, i) => ({ x: hx, z: railStart - i * 10, r: 7 }))],
    },
  };
}

// --- the arch -----------------------------------------------------------------------------------------------

function arch(atmo, M, place, yaw) {
  const island = makeIsland(atmo, { radius: 60, seed: 21, kind: 'plateau', rotation: yaw }, place.clone().add(new Vector3(0, -28, 0)));
  const { g, y } = onIsland(island);
  const a = mesh(archGeometry(84, 70, 8, 11, 'normal'), M.rock, 0, y(0, 0) - 2, 0);
  g.add(a);
  // Loose stones drifting around the arch, for scale.
  const rand = mulberry32(5);
  const extra = [];
  for (let i = 0; i < 9; i++) {
    // Off the island's footprint and clear of the flight line through the arch (local Z).
    const ang = (i / 9) * Math.PI * 2 + range(rand, -0.3, 0.3);
    const lp = new Vector3(Math.cos(ang) * range(rand, 78, 120), y(0, 0) + range(rand, 5, 75), Math.sin(ang) * range(rand, 78, 120));
    if (Math.abs(lp.x) < 30) lp.x += 40 * Math.sign(lp.x || 1);
    extra.push({ radius: range(rand, 2, 6), seed: 300 + i, kind: 'rock', grass: 0.4, position: lp.applyAxisAngle(new Vector3(0, 1, 0), yaw).add(island.position) });
  }
  return {
    island, group: g, animators: [], extra,
    solids: [{ c: [-42, 0], r: 7 }, { c: [42, 0], r: 7 }],
    sites: { fragment1: new Vector3(0, y(0, 0) + 40, 0).applyAxisAngle(new Vector3(0, 1, 0), yaw).add(island.position) },
    forest: { pines: 24, bushes: 14, keepOut: [{ x: -42, z: 0, r: 12 }, { x: 42, z: 0, r: 12 }] },
  };
}

// --- the observatory ------------------------------------------------------------------------------------------

function observatory(atmo, M, place, yaw) {
  const island = makeIsland(atmo, { radius: 48, seed: 31, kind: 'pillar', rotation: yaw, alignTop: true }, place);
  const { g, y } = onIsland(island);
  const gy = y(0, 0) - 0.3;
  g.add(mesh(new CylinderGeometry(13, 14, 7, 40), M.stone, 0, gy + 3.5, 0));
  g.add(mesh(new CylinderGeometry(14.2, 14.2, 0.6, 40), M.stoneDark, 0, gy + 7.1, 0));
  // The dome, with its observing slit and one fallen panel.
  const dome = mesh(new SphereGeometry(13, 48, 20, 0.4, Math.PI * 2 - 0.62, 0, Math.PI / 2), M.patina, 0, gy + 7.3, 0);
  dome.rotation.y = 0.5;
  g.add(dome);
  const hole = mesh(new SphereGeometry(13.05, 8, 4, 2.6, 0.5, 0.6, 0.45), M.dark, 0, gy + 7.3, 0, false);
  g.add(hole);
  // The telescope, aimed out of the slit at the sky where the sun was.
  const scope = new Group();
  scope.position.set(0, gy + 10, 0);
  scope.rotation.y = 0.5 + Math.PI * 1.5 + 0.31;
  const tube = mesh(new CylinderGeometry(2.1, 2.6, 24, 24), M.metal, 0, 8, 0);
  scope.add(tube);
  for (const yy of [-2, 6, 14]) scope.add(mesh(new TorusGeometry(2.55, 0.25, 8, 24).rotateX(Math.PI / 2), M.brass, 0, yy + 2, 0));
  scope.add(mesh(new CylinderGeometry(2.2, 2.2, 0.4, 24), M.dark, 0, 20.1, 0));
  scope.rotation.order = 'YXZ';
  scope.rotation.x = -0.75;
  g.add(scope);
  // Catwalk around the drum.
  g.add(mesh(new RingGeometry(14.2, 16.2, 48).rotateX(-Math.PI / 2), M.metal, 0, gy + 6.4, 0));
  g.add(mesh(new TorusGeometry(16.1, 0.08, 4, 64).rotateX(Math.PI / 2), M.metal, 0, gy + 7.5, 0));
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    g.add(mesh(new CylinderGeometry(0.06, 0.06, 1.1, 4), M.metal, Math.cos(a) * 16.1, gy + 6.95, Math.sin(a) * 16.1));
  }
  // An annex with a broken antenna.
  g.add(mesh(new BoxGeometry(7, 4, 5), M.stone, -17, y(-17, 12) + 2, 12));
  const ant = mesh(new CylinderGeometry(0.08, 0.1, 9, 5), M.metal, -17, y(-17, 12) + 8, 12);
  ant.rotation.z = 0.5;
  g.add(ant);
  return {
    island, group: g, animators: [],
    sites: {
      observatory: new Vector3(0, gy + 0.4, -24).applyAxisAngle(new Vector3(0, 1, 0), yaw).add(island.position),
      frag2: island.toWorld(-8, 17), obsLog: island.toWorld(-12.2, 9.5), obsCrate: island.toWorld(16, 6),
    },
    solids: [{ c: [0, 0], r: 14.6 }, { c: [-17, 12], hw: 3.6, hd: 2.6 }],
    // The landing pad in front of the dome; you roll in toward it from the island's edge.
    pad: { x: 0, z: -24, dir: [0, 1] },
    forest: { pines: 18, bushes: 18, keepOut: [{ x: 0, z: 0, r: 19 }, { x: -17, z: 12, r: 6 }, { x: 0, z: -26, r: 9 }, { x: 0, z: -36, r: 10 }] },
  };
}

// --- the wind gardens -----------------------------------------------------------------------------------------

function gardens(atmo, M, place, yaw, toward) {
  const island = makeIsland(atmo, { radius: 62, seed: 41, kind: 'plateau', palette: 'pale', rotation: yaw, alignTop: true }, place);
  const { g, y } = onIsland(island);
  const animators = [];
  const extra = [];
  // Three stone arches in a line, each hung with chimes.
  const chimes = [];
  const solids = [];
  [[-24, 8, 0.3], [0, -6, -0.1], [24, 6, 0.25]].forEach(([x, z, r], i) => {
    for (const s of [-1, 1]) solids.push({ c: [x + s * 9 * Math.cos(r), z - s * 9 * Math.sin(r)], r: 1.7 });
    const a = mesh(archGeometry(18, 19, 1.7, 60 + i, 'pale'), M.rock, x, y(x, z) - 0.5, z);
    a.rotation.y = r;
    g.add(a);
    for (let k = 0; k < 5; k++) {
      const len = 1.6 + k * 0.45;
      const pivot = new Group();
      pivot.position.set(x + (k - 2) * 1.2 * Math.cos(r), y(x, z) + 18.2, z - (k - 2) * 1.2 * Math.sin(r));
      pivot.add(mesh(new CylinderGeometry(0.008, 0.008, 0.8, 3), M.metal, 0, -0.4, 0, false));
      pivot.add(mesh(new CylinderGeometry(0.09, 0.09, len, 8), M.brass, 0, -0.8 - len / 2, 0));
      g.add(pivot);
      chimes.push({ pivot, phase: k * 1.7 + i * 2.1, f: 1.3 + k * 0.17 });
    }
  });
  animators.push((dt, time) => {
    for (const c of chimes) {
      c.pivot.rotation.z = Math.sin(time * c.f + c.phase) * 0.12 + Math.sin(time * 0.4 + c.phase) * 0.06;
      c.pivot.rotation.x = Math.sin(time * c.f * 0.8 + c.phase * 1.3) * 0.08;
    }
  });
  // Spiral rocks.
  [[-36, -26, 30], [34, -30, 24], [-8, 34, 36], [40, 28, 20]].forEach(([x, z, h], i) => {
    spiralRock(g, M, x, z, y(x, z) - 0.5, h, 70 + i);
    solids.push({ c: [x, z], r: 2.6 });
  });

  // Stepping stones curving off toward the next stream, and two satellite islands.
  const dir = toward.clone().sub(place).setY(0).normalize();
  const side = new Vector3(-dir.z, 0, dir.x);
  for (let i = 0; i < 10; i++) {
    const t = i / 9;
    const p = place.clone().addScaledVector(dir, 75 + t * 150).addScaledVector(side, Math.sin(t * 3) * 40).add(new Vector3(0, -10 - t * 12 + Math.sin(i * 2.1) * 4, 0));
    extra.push({ radius: 4 + (i % 3) * 2.5, seed: 400 + i, kind: 'rock', palette: 'pale', grass: 0.6, position: p });
  }
  extra.push({ radius: 26, seed: 47, kind: 'plateau', palette: 'pale', position: place.clone().addScaledVector(side, 150).add(new Vector3(0, -40, -30)), forest: { pines: 16, bushes: 8 } });
  extra.push({ radius: 17, seed: 48, kind: 'pillar', palette: 'pale', position: place.clone().addScaledVector(side, -140).add(new Vector3(0, 30, 40)), forest: { pines: 7, bushes: 5 } });
  return {
    island, group: g, animators, extra, solids,
    sites: {
      gardens: new Vector3(0, y(0, 20) + 0.4, 20).applyAxisAngle(new Vector3(0, 1, 0), yaw).add(island.position),
      wingsCrate: island.toWorld(22, 30), chimeBox: island.toWorld(-12, 16),
    },
    pad: { x: 6, z: 22, dir: [0, -1] },
    forest: { pines: 26, bushes: 30, keepOut: [{ x: 6, z: 32, r: 10 }, { x: -24, z: 8, r: 11 }, { x: 0, z: -6, r: 11 }, { x: 24, z: 6, r: 11 }, { x: -36, z: -26, r: 5 }, { x: 34, z: -30, r: 5 }, { x: -8, z: 34, r: 5 }, { x: 40, z: 28, r: 5 }] },
  };
}

// --- the storm archipelago ---------------------------------------------------------------------------------

function stormIsles(atmo, M, centre, radius, shelterPlace, streams) {
  const rand = mulberry32(81);
  const extra = [];
  const nearStream = (x, y, z, r) => streams.some((s) => s.pts.some((p) => Math.hypot(p.x - x, p.z - z) < r + s.radius + 30 && Math.abs(p.y - y) < r * 3 + 80));
  let tries = 0;
  while (extra.length < 16 && tries++ < 400) {
    const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * radius * 0.8;
    const x = centre.x + Math.cos(a) * d, z = centre.z + Math.sin(a) * d;
    const big = rand() < 0.3;
    const r = big ? range(rand, 30, 50) : range(rand, 10, 26);
    const yy = range(rand, 250, 470);
    if (nearStream(x, yy, z, r)) continue;
    if (Math.hypot(x - shelterPlace.x, z - shelterPlace.z) < r + 90) continue;
    if (extra.some((e) => Math.hypot(e.position.x - x, e.position.z - z) < e.radius + r + 40)) continue;
    extra.push({ radius: r, seed: 800 + extra.length, kind: rand() < 0.6 ? 'spire' : 'pillar', palette: 'storm', grass: 0.4, position: new Vector3(x, yy, z), forest: { pines: Math.round(r / 6), bushes: 2 } });
  }
  // The lightning-rod station sits on the biggest isle near the middle.
  extra.sort((p, q) => Math.hypot(p.position.x - centre.x, p.position.z - centre.z) / p.radius - Math.hypot(q.position.x - centre.x, q.position.z - centre.z) / q.radius);
  const stationIsle = extra[0];
  stationIsle.kind = 'plateau';
  stationIsle.radius = Math.max(stationIsle.radius, 34);
  stationIsle.forest = { pines: 4, bushes: 4, keepOut: [{ x: 0, z: 0, r: 14 }] };
  return { extra, stationIsle };
}

function lightningStation(M, island) {
  const { g, y } = onIsland(island);
  const gy = y(0, 0) - 0.3;
  const mast = latticeMast(30, 3.2, 0.8, M.rust);
  mast.position.set(0, gy, 0);
  g.add(mast);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const rod = mesh(new CylinderGeometry(0.06, 0.12, 14, 5), M.copper, Math.cos(a) * 0.8, gy + 37, Math.sin(a) * 0.8);
    rod.rotation.z = Math.cos(a) * 0.12;
    rod.rotation.x = Math.sin(a) * 0.12;
    g.add(rod);
  }
  g.add(mesh(new SphereGeometry(0.7, 12, 10), M.copper, 0, gy + 44.5, 0));
  g.add(mesh(new BoxGeometry(7, 3.4, 6), M.concrete, 8, y(8, 6) + 1.5, 6));
  g.add(mesh(new BoxGeometry(1.2, 2.2, 0.1), M.dark, 8, y(8, 6) + 1.1, 2.96, false));
  return { group: g, solids: [{ c: [0, 0], r: 3.6 }, { c: [8, 6], hw: 3.6, hd: 3.1 }], top: new Vector3(0, gy + 44, 0).applyAxisAngle(new Vector3(0, 1, 0), island.rotation).add(island.position) };
}

function shelter(atmo, M, place, yaw) {
  const island = makeIsland(atmo, { radius: 44, seed: 91, kind: 'plateau', palette: 'storm', rotation: yaw, alignTop: true }, place);
  const { g, y } = onIsland(island);
  const gy = y(0, 10);
  // The overhang: a flat slab of rock held up at the back by a thick column, open at the front (-Z).
  const slab = makeIsland(atmo, { radius: 30, seed: 92, kind: 'rock', palette: 'storm', depthScale: 0.35, grass: 0.5, rotation: yaw + 0.4 },
    new Vector3(0, gy + 24, 18).applyAxisAngle(new Vector3(0, 1, 0), yaw).add(island.position));
  g.add(mesh(columnGeometry(26, 9, 7, 93, 'storm'), M.rock, 0, gy - 1, 34));
  g.add(mesh(columnGeometry(24, 4, 3, 94, 'storm'), M.rock, -18, y(-18, 26) - 1, 26));
  // Something to shelter with: a tarp-roofed crate and a lamp.
  g.add(mesh(new BoxGeometry(2.2, 1.4, 1.6), M.wood, 6, y(6, 20) + 0.7, 20));
  const lampY = y(-4, 16) + 2.2;
  g.add(mesh(new CylinderGeometry(0.05, 0.07, 2.2, 5), M.metal, -4, lampY - 1.1, 16));
  g.add(mesh(new SphereGeometry(0.22, 10, 8), M.lamp, -4, lampY, 16, false));
  const halo = glowSprite(0xffc27a, 6, 0);
  halo.position.set(-4, lampY, 16);
  g.add(halo);
  return {
    island, group: g, animators: [], lamps: [halo], slab,
    sites: { shelter: new Vector3(0, gy + 0.4, 14).applyAxisAngle(new Vector3(0, 1, 0), yaw).add(island.position), shelterTin: island.toWorld(6, 18.4) },
    solids: [{ c: [0, 34], r: 9.2 }, { c: [-18, 26], r: 4.2 }, { c: [6, 20], hw: 1.2, hd: 0.9 }, { c: [-4, 16], r: 0.25 }],
    // Come in low from the open side, under the overhang.
    pad: { x: 0, z: 10, dir: [0, 1] },
    forest: { pines: 10, bushes: 12, keepOut: [{ x: 0, z: 18, r: 26 }] },
  };
}

// --- the beacon ------------------------------------------------------------------------------------------------

function beacon(atmo, M, place, yaw) {
  const island = makeIsland(atmo, { radius: 40, seed: 61, kind: 'pillar', palette: 'pale', rotation: yaw, alignTop: true, depthScale: 0.8 }, place);
  const { g, y } = onIsland(island);
  const gy = y(0, 0) - 0.4;
  // Tower: a tapered stone lathe with dark iron bands, a gallery and the lantern room.
  const prof = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    prof.push(new Vector2(6.4 - t * 2.6 + (t < 0.06 ? 0.8 : 0), t * 44));
  }
  g.add(mesh(new LatheGeometry(prof, 40), M.stone, 0, gy, 0));
  for (const h of [9, 20, 31]) g.add(mesh(new CylinderGeometry(6.4 - (h / 44) * 2.6 + 0.12, 6.4 - (h / 44) * 2.6 + 0.12, 0.7, 40), M.stoneDark, 0, gy + h, 0));
  g.add(mesh(new BoxGeometry(1.8, 3.2, 0.6), M.dark, 0, gy + 1.6, -6.2, false));
  g.add(mesh(new CylinderGeometry(5.6, 4.6, 1.1, 40), M.stoneDark, 0, gy + 44.4, 0));
  g.add(mesh(new TorusGeometry(5.4, 0.07, 4, 64).rotateX(Math.PI / 2), M.metal, 0, gy + 46.1, 0));
  g.add(mesh(new CylinderGeometry(3.1, 3.1, 5.2, 32, 1, true), M.glass, 0, gy + 47.6, 0, false));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    g.add(mesh(new BoxGeometry(0.18, 5.2, 0.18), M.metal, Math.cos(a) * 3.1, gy + 47.6, Math.sin(a) * 3.1));
  }
  g.add(mesh(new ConeGeometry(3.6, 3.4, 32), M.copper, 0, gy + 51.9, 0));
  g.add(mesh(new SphereGeometry(0.35, 10, 8), M.copper, 0, gy + 53.8, 0));
  const core = mesh(new SphereGeometry(1.3, 16, 12), M.core, 0, gy + 47.4, 0, false);
  g.add(core);
  const glowNear = glowSprite(0xffd08a, 26, 0.8);
  glowNear.position.copy(core.position);
  g.add(glowNear);
  const glowFar = glowSprite(0xffb85a, 90, 0.35);
  glowFar.position.copy(core.position);
  g.add(glowFar);
  // Mirror array in a ring, each panel tipped toward the lantern.
  const solids = [{ c: [0, 0], r: 7.3 }];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const x = Math.cos(a) * 22, z = Math.sin(a) * 22, yy = y(x, z);
    solids.push({ c: [x, z], r: 0.35 });
    g.add(mesh(new CylinderGeometry(0.12, 0.16, 3, 6), M.metal, x, yy + 1.5, z));
    const panel = mesh(new BoxGeometry(4.2, 3, 0.18), M.mirror, x, yy + 3.6, z);
    panel.rotation.order = 'YXZ';
    panel.rotation.y = Math.atan2(-x, -z);
    panel.rotation.x = -Math.atan2(gy + 47 - (yy + 3.6), Math.hypot(x, z));
    g.add(panel);
  }
  // The three sockets for the sun fragments, in front of the door.
  const sockets = [];
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 3.2, z = -11;
    const yy = y(x, z);
    solids.push({ c: [x, z], r: 0.95 });
    g.add(mesh(new CylinderGeometry(0.75, 0.9, 1.2, 16), M.stone, x, yy + 0.6, z));
    const ring = mesh(new TorusGeometry(0.42, 0.07, 6, 20).rotateX(Math.PI / 2), M.socket, x, yy + 1.22, z, false);
    g.add(ring);
    sockets.push(ring);
  }
  let lit = 0;
  const animators = [(dt, time) => {
    // A slow, quiet pulse until the fragments are placed; then full light.
    const pulse = 0.62 + 0.38 * Math.sin(time * 1.25);
    const k = lit > 0 ? 1 + lit * 1.5 : 0.55 + pulse * 0.45;
    M.core.color.copy(M.core.userData.base).multiplyScalar(k);
    glowNear.material.opacity = 0.55 * k;
    glowFar.material.opacity = 0.22 * k * (0.8 + pulse * 0.2);
  }];
  return {
    island, group: g, animators, sockets, solids,
    setLit(v) { lit = v; },
    sites: {
      beacon: new Vector3(0, gy + 0.4, -16).applyAxisAngle(new Vector3(0, 1, 0), yaw).add(island.position),
      light: new Vector3(0, gy + 47.4, 0).applyAxisAngle(new Vector3(0, 1, 0), yaw).add(island.position),
      sockets: island.toWorld(0, -13.6), keeper: island.toWorld(-5.5, -9),
    },
    // Off to one side of the door, clear of the mirrors.
    pad: { x: 6, z: -17, dir: [0, 1] },
    forest: { pines: 22, bushes: 24, keepOut: [{ x: 0, z: 0, r: 26 }, { x: 0, z: -12, r: 8 }, { x: 6, z: -27, r: 11 }] },
  };
}

export const LANDMARKS = { outpost, arch, observatory, gardens, stormIsles, lightningStation, shelter, beacon, glowSprite };
export { materials };
