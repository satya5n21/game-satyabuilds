// The glider, built in code: a lathed fuselage, long slender wings (span ~1.85x the fuselage, aspect ratio
// ~18, obs 12) with dihedral and small upturned tips, a T-tail, a glass canopy with the pilot inside, a
// small pusher prop on a pylon for the motor, moving ailerons / elevator / rudder, nav lights and wingtip
// trails. Forward is -Z, up is +Y, right is +X.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CapsuleGeometry, Color, CylinderGeometry, DoubleSide,
  Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, ShaderMaterial,
  SphereGeometry, Vector2, Vector3, BoxGeometry, CircleGeometry,
} from 'three';

// ---------------------------------------------------------------------------------------------------------
// Lofting helpers

const yt = (u, t) => 5 * t * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1015 * u ** 4);

/** Closed airfoil loop [u (0 = leading edge, 1 = trailing edge), v (thickness, relative to chord)]. */
function airfoil(n = 12, t = 0.12, camber = 0.02, u0 = 0, u1 = 1) {
  const pts = [];
  const at = (i) => u0 + (u1 - u0) * 0.5 * (1 + Math.cos((Math.PI * i) / n));
  for (let i = 0; i <= n; i++) {
    const u = at(i);
    pts.push([(u - u0) / (u1 - u0), yt(u, t) + camber * 4 * u * (1 - u)]);
  }
  for (let i = n - 1; i >= 1; i--) {
    const u = at(i);
    pts.push([(u - u0) / (u1 - u0), -yt(u, t) * 0.7 + camber * 4 * u * (1 - u)]);
  }
  return pts;
}

/**
 * Loft an airfoil loop through sections. mode 'wing': span along x, thickness along y.
 * mode 'fin': span along y, thickness along x. Each section: { x, y, z (leading edge), chord }.
 * Winding is fixed automatically so normals point outward.
 */
function loft(loop, sections, mode, outward) {
  const pos = [];
  const idx = [];
  const n = loop.length;
  for (const s of sections) {
    for (const [u, v] of loop) {
      if (mode === 'wing') pos.push(s.x, s.y + v * s.chord, s.z + u * s.chord);
      else pos.push(s.x + v * s.chord, s.y, s.z + u * s.chord);
    }
  }
  for (let j = 0; j < sections.length - 1; j++) {
    for (let k = 0; k < n; k++) {
      const a = j * n + k, b = j * n + ((k + 1) % n), c = (j + 1) * n + ((k + 1) % n), d = (j + 1) * n + k;
      idx.push(a, b, c, a, c, d);
    }
  }
  const geo = new BufferGeometry();
  // Caps: a fan from each end section's centre.
  const capStart = [];
  const capEnd = [];
  for (const [which, list, j] of [['start', capStart, 0], ['end', capEnd, sections.length - 1]]) {
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < n; k++) { cx += pos[(j * n + k) * 3]; cy += pos[(j * n + k) * 3 + 1]; cz += pos[(j * n + k) * 3 + 2]; }
    const ci = pos.length / 3;
    pos.push(cx / n, cy / n, cz / n);
    for (let k = 0; k < n; k++) list.push(ci, j * n + k, j * n + ((k + 1) % n));
    void which;
  }
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  const flipIfNeeded = (tris, wantDir) => {
    // Compare the first triangle's normal with the wanted direction.
    const p = (i) => new Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    const [a, b, c] = [p(tris[0]), p(tris[1]), p(tris[2])];
    const nrm = b.clone().sub(a).cross(c.clone().sub(a));
    if (nrm.dot(wantDir) < 0) for (let i = 0; i < tris.length; i += 3) [tris[i + 1], tris[i + 2]] = [tris[i + 2], tris[i + 1]];
    return tris;
  };
  // Body: the triangle on the upper/outer side at mid-chord of section 0 should face +thickness.
  const thick = mode === 'wing' ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  const k0 = Math.floor(n / 4);
  const bodyProbe = [k0, k0 + 1, n + k0 + 1];
  const p = (i) => new Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  const nb = p(bodyProbe[1]).sub(p(bodyProbe[0])).cross(p(bodyProbe[2]).sub(p(bodyProbe[0])));
  if (nb.dot(thick) < 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  flipIfNeeded(capStart, outward.clone().negate());
  flipIfNeeded(capEnd, outward);
  geo.setIndex([...idx, ...capStart, ...capEnd]);
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------------------------------------

const SEMISPAN = 6.6;
const DIHEDRAL = Math.tan((3.5 * Math.PI) / 180);

function wingStation(s, side) {
  const chord = 1.05 - 0.65 * Math.pow(s, 1.25);
  const z = -0.78 + s * 0.36;
  const y = 0.26 + s * SEMISPAN * DIHEDRAL + Math.pow(Math.max(0, s - 0.9) / 0.1, 2) * 0.28;
  return { x: side * s * SEMISPAN, y, z, chord };
}

const AIL = [0.55, 0.92];
const AIL_FRAC = 0.27;

function buildWing(side) {
  const loop = airfoil(12, 0.13, 0.025);
  const st = (s, frac = 1) => { const w = wingStation(s, side); return { ...w, chord: w.chord * frac }; };
  const sections = [
    st(0), st(0.15), st(0.35), st(AIL[0]), st(AIL[0] + 0.0001, 1 - AIL_FRAC), st(0.75, 1 - AIL_FRAC),
    st(AIL[1] - 0.0001, 1 - AIL_FRAC), st(AIL[1]), st(0.96), st(1),
  ];
  // Re-shape the loop for the short sections: chord shrinks but thickness should not grow relative to
  // the full chord, so scale v by 1/frac there. Simpler: keep v relative (the cut is near the thin rear).
  return loft(loop, sections, 'wing', new Vector3(side, 0, 0));
}

function buildAileron(side) {
  const a = wingStation(AIL[0] + 0.004, side), b = wingStation(AIL[1] - 0.004, side);
  const hingeA = new Vector3(a.x, a.y, a.z + a.chord * (1 - AIL_FRAC));
  const hingeB = new Vector3(b.x, b.y, b.z + b.chord * (1 - AIL_FRAC));
  const loop = airfoil(6, 0.09, 0);
  const secs = [AIL[0] + 0.004, 0.75, AIL[1] - 0.004].map((s) => {
    const w = wingStation(s, side);
    return { x: w.x - hingeA.x, y: w.y - hingeA.y - 0.006, z: w.z + w.chord * (1 - AIL_FRAC) - hingeA.z, chord: w.chord * AIL_FRAC };
  });
  const geo = loft(loop, secs, 'wing', new Vector3(side, 0, 0));
  return { geo, hinge: hingeA, axis: hingeB.clone().sub(hingeA).normalize() };
}

function fuselageGeometry() {
  const prof = [
    [0, 0], [0.12, 0.08], [0.24, 0.25], [0.34, 0.55], [0.41, 0.95], [0.45, 1.5], [0.45, 2.2], [0.41, 2.8],
    [0.32, 3.4], [0.2, 4.2], [0.13, 5.0], [0.11, 6.0], [0.09, 6.8], [0.05, 7.0], [0, 7.02],
  ].map(([r, y]) => new Vector2(r, y));
  const geo = new LatheGeometry(prof, 28);
  geo.rotateX(Math.PI / 2);
  geo.scale(1, 0.94, 1);
  geo.translate(0, 0, -2.8);
  return geo;
}

// ---------------------------------------------------------------------------------------------------------
// Wingtip trails: two ribbons of recent tip positions, brightest near the wing, fading with age.

class Trails {
  constructor(count = 46) {
    this.count = count;
    this.points = [[], []];
    const geo = new BufferGeometry();
    const n = count * 2 * 2;
    this.pos = new Float32Array(n * 3);
    this.age = new Float32Array(n);
    const idx = [];
    for (let r = 0; r < 2; r++) {
      const base = r * count * 2;
      for (let i = 0; i < count - 1; i++) {
        const a = base + i * 2;
        idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
      }
    }
    geo.setIndex(idx);
    geo.setAttribute('position', new BufferAttribute(this.pos, 3));
    geo.setAttribute('aAge', new BufferAttribute(this.age, 1));
    this.material = new ShaderMaterial({
      uniforms: { uOpacity: { value: 0 }, uColor: { value: new Color(1, 0.95, 0.9) } },
      vertexShader: `attribute float aAge; varying float vAge; void main(){ vAge = aAge; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float uOpacity; uniform vec3 uColor; varying float vAge; void main(){ float a = (1.0 - vAge) * (1.0 - vAge) * uOpacity; gl_FragColor = vec4(uColor * a, a); }`,
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    });
    this.mesh = new Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
    this.geo = geo;
    this._v = new Vector3();
  }

  push(tips, up, strength) {
    for (let r = 0; r < 2; r++) {
      const list = this.points[r];
      list.unshift(tips[r].clone());
      if (list.length > this.count) list.pop();
    }
    const w = 0.06;
    for (let r = 0; r < 2; r++) {
      const list = this.points[r];
      for (let i = 0; i < this.count; i++) {
        const p = list[Math.min(i, list.length - 1)] || tips[r];
        const k = (r * this.count + i) * 2;
        this.pos.set([p.x + up.x * w, p.y + up.y * w, p.z + up.z * w], k * 3);
        this.pos.set([p.x - up.x * w, p.y - up.y * w, p.z - up.z * w], (k + 1) * 3);
        const age = i / (this.count - 1);
        this.age[k] = age;
        this.age[k + 1] = age;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aAge.needsUpdate = true;
    this.material.uniforms.uOpacity.value += (strength - this.material.uniforms.uOpacity.value) * 0.1;
  }
}

// ---------------------------------------------------------------------------------------------------------

export class Glider {
  constructor(atmo) {
    const group = new Group();
    group.name = 'glider';
    const white = atmo.patch(new MeshPhysicalMaterial({ color: 0xf0e8dc, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.18 }));
    const copper = atmo.patch(new MeshStandardMaterial({ color: 0xb46a3c, roughness: 0.36, metalness: 0.7 }));
    const dark = atmo.patch(new MeshStandardMaterial({ color: 0x24272f, roughness: 0.55, metalness: 0.2 }));
    const glass = atmo.patch(new MeshPhysicalMaterial({ color: 0x141b28, roughness: 0.04, metalness: 0.2, clearcoat: 1, transparent: true, opacity: 0.86 }));
    this.materials = { white, copper, dark, glass };

    const add = (geo, mat, cast = true) => { const m = new Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; group.add(m); return m; };

    add(fuselageGeometry(), white);
    // Copper nose cap and a thin copper stripe along the fuselage.
    const nose = add(new SphereGeometry(0.2, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), copper);
    nose.rotation.x = -Math.PI / 2;
    nose.position.set(0, 0, -2.68);
    nose.scale.set(1, 1, 0.9);
    const stripe = add(new BoxGeometry(0.03, 0.05, 3.2), copper, false);
    stripe.position.set(0.43, 0.02, -0.4);
    const stripe2 = stripe.clone();
    stripe2.position.x = -0.43;
    group.add(stripe2);

    // Canopy and pilot.
    const canopy = add(new SphereGeometry(1, 24, 16), glass, false);
    canopy.scale.set(0.36, 0.31, 0.95);
    canopy.position.set(0, 0.27, -1.55);
    const head = add(new SphereGeometry(0.125, 14, 10), dark, false);
    head.position.set(0, 0.36, -1.45);
    const shoulders = add(new CapsuleGeometry(0.16, 0.22, 4, 8), dark, false);
    shoulders.rotation.z = Math.PI / 2;
    shoulders.position.set(0, 0.16, -1.36);
    head.userData.pilot = shoulders.userData.pilot = true;
    this.pilot = [head, shoulders];

    // Wings and ailerons.
    this.ailerons = [];
    for (const side of [-1, 1]) {
      add(buildWing(side), white);
      const a = buildAileron(side);
      const pivot = new Group();
      pivot.position.copy(a.hinge);
      const m = new Mesh(a.geo, white);
      m.castShadow = true;
      pivot.add(m);
      group.add(pivot);
      this.ailerons.push({ pivot, axis: a.axis, side });
      // Copper wingtips.
      const tip = wingStation(1, side);
      const cap = add(new BoxGeometry(0.05, 0.06, tip.chord * 0.9), copper, false);
      cap.position.set(tip.x, tip.y + 0.01, tip.z + tip.chord * 0.45);
    }

    // T-tail: fin + rudder, stabiliser + elevator.
    const finLoop = airfoil(10, 0.11, 0);
    const finSec = (h, frac0, frac1) => {
      const chord = 1.0 - 0.38 * h;
      const z = 3.12 + 0.42 * h;
      return { x: 0, y: 0.05 + h * 1.25, z: z + chord * frac0, chord: chord * (frac1 - frac0) };
    };
    add(loft(finLoop, [0, 0.5, 1].map((h) => finSec(h, 0, 0.65)), 'fin', new Vector3(0, 1, 0)), white);
    const rudderLoop = airfoil(6, 0.07, 0);
    const r0 = finSec(0, 0.65, 1), r1 = finSec(1, 0.65, 1);
    this.rudder = new Group();
    this.rudder.position.set(0, r0.y, r0.z);
    const rudderGeo = loft(rudderLoop, [finSec(0, 0.65, 1), finSec(0.5, 0.65, 1), finSec(1, 0.65, 1)].map((s) => ({ ...s, y: s.y - r0.y, z: s.z - r0.z })), 'fin', new Vector3(0, 1, 0));
    const rudderMesh = new Mesh(rudderGeo, copper);
    rudderMesh.castShadow = true;
    this.rudder.add(rudderMesh);
    this.rudderAxis = new Vector3(0, r1.y - r0.y, r1.z - r0.z).normalize();
    group.add(this.rudder);

    const stabLoop = airfoil(10, 0.1, 0);
    const stabSec = (s, side, frac0, frac1) => {
      const chord = 0.62 - 0.26 * s;
      const z = 3.56 + 0.12 * s;
      return { x: side * s * 1.5, y: 1.33, z: z + chord * frac0, chord: chord * (frac1 - frac0) };
    };
    this.elevators = [];
    for (const side of [-1, 1]) {
      add(loft(stabLoop, [0, 0.5, 1].map((s) => stabSec(s, side, 0, 0.64)), 'wing', new Vector3(side, 0, 0)), white);
      const e0 = stabSec(0, side, 0.64, 1);
      const pivot = new Group();
      pivot.position.set(0, e0.y, e0.z);
      const egeo = loft(airfoil(6, 0.07, 0), [0, 0.5, 1].map((s) => { const q = stabSec(s, side, 0.64, 1); return { ...q, y: q.y - e0.y, z: q.z - e0.z }; }), 'wing', new Vector3(side, 0, 0));
      const em = new Mesh(egeo, white);
      em.castShadow = true;
      pivot.add(em);
      group.add(pivot);
      this.elevators.push(pivot);
    }

    // Motor pylon with a small two-blade pusher prop.
    const pylon = add(new BoxGeometry(0.07, 0.62, 0.28), dark);
    pylon.position.set(0, 0.62, 0.42);
    const hub = add(new CylinderGeometry(0.07, 0.09, 0.22, 12), copper, false);
    hub.rotation.x = Math.PI / 2;
    hub.position.set(0, 0.95, 0.6);
    this.prop = new Group();
    this.prop.position.set(0, 0.95, 0.72);
    for (const s of [-1, 1]) {
      const blade = new Mesh(new BoxGeometry(0.075, 0.68, 0.018), dark);
      blade.position.y = s * 0.36;
      blade.rotation.y = s * 0.35;
      blade.castShadow = true;
      this.prop.add(blade);
    }
    group.add(this.prop);
    this.propDisc = new Mesh(new CircleGeometry(0.72, 32), new MeshBasicMaterial({ color: 0x9aa0aa, transparent: true, opacity: 0, depthWrite: false }));
    this.propDisc.position.copy(this.prop.position);
    group.add(this.propDisc);

    // Nav lights (bright enough to bloom at dusk): red left, green right, white strobe on the fin.
    const lamp = (r, g, b) => new MeshBasicMaterial({ color: new Color(r, g, b), fog: false });
    const tipL = wingStation(1, -1), tipR = wingStation(1, 1);
    this.navL = add(new SphereGeometry(0.06, 8, 6), lamp(6, 0.35, 0.25), false);
    this.navL.position.set(tipL.x, tipL.y + 0.02, tipL.z + 0.05);
    this.navR = add(new SphereGeometry(0.06, 8, 6), lamp(0.3, 5, 0.9), false);
    this.navR.position.set(tipR.x, tipR.y + 0.02, tipR.z + 0.05);
    this.strobeMat = lamp(6, 6, 6);
    this.strobe = add(new SphereGeometry(0.05, 8, 6), this.strobeMat, false);
    this.strobe.position.set(0, 1.4, 4.0);
    // A warm lantern under the canopy that brightens with each sun fragment carried.
    this.lanternMat = lamp(0, 0, 0);
    this.lantern = add(new SphereGeometry(0.09, 10, 8), this.lanternMat, false);
    this.lantern.position.set(0, 0.12, -2.05);

    this.group = group;
    this.trails = new Trails();
    this.tipLocal = [new Vector3(tipL.x, tipL.y, tipL.z + tipL.chord), new Vector3(tipR.x, tipR.y, tipR.z + tipR.chord)];
    this._tips = [new Vector3(), new Vector3()];
    this._up = new Vector3();
    this.propAngle = 0;
    this.time = 0;
    this.fragments = 0;
  }

  /** The pilot sits in the cockpit only while flying; on foot they are out on the island. */
  setPilot(visible) { for (const m of this.pilot) m.visible = visible; }

  /** state: { position, quaternion, roll, pitch (inputs, smoothed), boost (0..1), speed, g } */
  update(dt, state) {
    this.time += dt;
    const g = this.group;
    g.position.copy(state.position);
    g.quaternion.copy(state.quaternion);

    for (const a of this.ailerons) a.pivot.quaternion.setFromAxisAngle(a.axis, state.roll * 0.38 * a.side);
    for (const e of this.elevators) e.rotation.x = state.pitch * 0.32;
    this.rudder.quaternion.setFromAxisAngle(this.rudderAxis, -state.roll * 0.18);

    // The prop windmills slowly when the motor is off and blurs into a disc under power.
    const spin = 3 + state.boost * 70;
    this.propAngle += spin * dt;
    this.prop.rotation.z = this.propAngle;
    this.prop.visible = state.boost < 0.6;
    this.propDisc.material.opacity = Math.max(0, state.boost - 0.3) * 0.35;

    const strobeOn = (this.time % 1.4) < 0.07;
    this.strobeMat.color.setScalar(strobeOn ? 9 : 0.0);
    const glow = Math.min(3, this.fragments) / 3;
    this.lanternMat.color.setRGB(6 * glow, 3.6 * glow, 1.3 * glow);

    g.updateMatrixWorld();
    for (let i = 0; i < 2; i++) this._tips[i].copy(this.tipLocal[i]).applyMatrix4(g.matrixWorld);
    this._up.set(0, 1, 0).applyQuaternion(g.quaternion);
    const strength = Math.min(1, Math.max(0, (state.speed - 34) / 20) + Math.max(0, state.g - 1.3) * 0.8) * 0.5;
    this.trails.push(this._tips, this._up, strength);
  }
}
