// The things the journey hands you: sun fragments, the ring course, landing pads with their approach
// lights, and the small props that hold recordings and upgrades. All built from simple shapes and lit
// like the rest of the world (patched for the shared fog), with additive glows for what gives off light.
import {
  AdditiveBlending, BoxGeometry, Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, OctahedronGeometry, ShaderMaterial, SphereGeometry, TorusGeometry, Vector3,
} from 'three';

const UP = new Vector3(0, 1, 0);

// --- sun fragments -------------------------------------------------------------------------------------

const pillarVertex = /* glsl */ `
varying float vY;
varying float vFacing;
uniform float uHalf;
void main() {
  vY = position.y / uHalf;
  vec3 n = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vFacing = abs(dot(n, normalize(cameraPosition - w.xyz)));
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const pillarFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vY;
varying float vFacing;
void main() {
  // vY can land a hair past +-1 at the ends: never pow() a negative (NaN, which bloom spreads to black).
  float fade = pow(max(1.0 - abs(vY), 0.0), 2.2) * vFacing * vFacing;
  gl_FragColor = vec4(uColor * fade * uOpacity, 1.0);
}
`;

/** A soft vertical shaft of light, so a fragment can be found from far away. */
export function lightPillar(height, radius, color, opacity) {
  const geo = new CylinderGeometry(radius, radius, height, 16, 1, true);
  const m = new Mesh(geo, new ShaderMaterial({
    uniforms: { uColor: { value: new Color(color) }, uOpacity: { value: opacity }, uHalf: { value: height / 2 } },
    vertexShader: pillarVertex, fragmentShader: pillarFragment,
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
  }));
  m.renderOrder = 29;
  m.frustumCulled = false;
  return m;
}

export class Fragment {
  /** A piece of the sun: a slowly turning gold crystal with a glow, and a shaft of light above and below. */
  constructor(atmo, glowSprite, position, { size = 1, pillar = 220 } = {}) {
    this.home = position.clone();
    this.position = position.clone();
    this.size = size;
    this.group = new Group();
    this.group.position.copy(position);
    const geo = new OctahedronGeometry(1, 0);
    geo.scale(0.8 * size, 1.55 * size, 0.8 * size);
    const mat = atmo.patch(new MeshStandardMaterial({
      color: 0xffe0b0, emissive: new Color(1.0, 0.6, 0.22), emissiveIntensity: 2.8, roughness: 0.3, flatShading: true,
    }));
    this.crystal = new Mesh(geo, mat);
    this.group.add(this.crystal);
    this.glow = glowSprite(0xffc070, 9 * size, 0.85);
    this.halo = glowSprite(0xffa850, 40 * size, 0.3);
    this.group.add(this.glow, this.halo);
    if (pillar > 0) {
      this.pillar = lightPillar(pillar, 1.2 * size, 0xffb060, 0.35);
      this.group.add(this.pillar);
    }
    this.taken = false;
    this.fly = null;
    this.phase = Math.random() * 6.28;
  }

  /** Sends the crystal flying into target() (the glider's cockpit or the pilot's hands). */
  take(target) {
    if (this.taken) return;
    this.taken = true;
    this.fly = { t: 0, from: this.group.position.clone(), target };
    if (this.pillar) this.pillar.visible = false;
  }

  /** Removes it outright (restoring a save). */
  hide() {
    this.taken = true;
    this.fly = null;
    this.group.visible = false;
  }

  update(dt, time) {
    if (!this.group.visible) return;
    if (this.fly) {
      const f = this.fly;
      f.t = Math.min(1, f.t + dt / 0.7);
      const e = f.t * f.t * (3 - 2 * f.t);
      this.group.position.lerpVectors(f.from, f.target(), e);
      this.group.scale.setScalar(1 - e * 0.85);
      this.halo.material.opacity = 0.3 * (1 - e);
      if (f.t >= 1) { this.group.visible = false; this.fly = null; }
      return;
    }
    this.group.position.y = this.home.y + Math.sin(time * 1.3 + this.phase) * 0.35 * this.size;
    this.position.copy(this.group.position);
    this.crystal.rotation.y += dt * 0.8;
    this.glow.material.opacity = 0.75 + Math.sin(time * 2.1 + this.phase) * 0.15;
  }
}

// --- the ring course --------------------------------------------------------------------------------------

export class Rings {
  /** Rings down the middle of a wind stream, to teach riding it. */
  constructor(atmo, stream, count = 10) {
    this.count = count;
    this.list = [];
    this.group = new Group();
    const geo = new TorusGeometry(10, 0.3, 8, 72);
    for (let i = 0; i < count; i++) {
      const k = Math.round((0.1 + (i / (count - 1)) * 0.84) * (stream.pts.length - 1));
      const mat = atmo.patch(new MeshBasicMaterial({ color: new Color(2.2, 1.7, 1.05), transparent: true, opacity: 0.85, depthWrite: false }));
      const m = new Mesh(geo, mat);
      m.position.copy(stream.pts[k]);
      m.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), stream.tans[k]);
      m.renderOrder = 12;
      this.group.add(m);
      this.list.push({ mesh: m, passed: false, fade: 0 });
    }
    this.passed = 0;
    this.last = -1;
  }

  get finished() { return this.passed >= this.count || this.last >= this.count - 1; }

  /** The next ring to aim for. */
  next() {
    for (let i = this.last + 1; i < this.count; i++) if (!this.list[i].passed) return this.list[i].mesh.position;
    return null;
  }

  /** Returns the index of a ring flown through this frame, or -1. */
  update(dt, time, pos) {
    let hit = -1;
    this.list.forEach((r, i) => {
      if (!r.passed && r.mesh.position.distanceTo(pos) < 12.5) {
        r.passed = true;
        this.passed++;
        this.last = Math.max(this.last, i);
        hit = i;
      }
      const m = r.mesh.material;
      if (r.passed) {
        r.fade = Math.min(1, r.fade + dt * 1.6);
        r.mesh.scale.setScalar(1 + r.fade * 0.5);
        m.opacity = 0.85 * (1 - r.fade);
        r.mesh.visible = r.fade < 1;
      } else {
        // The next ring breathes, so the eye finds it.
        const next = i === this.last + 1 || (this.last < 0 && i === 0);
        m.opacity = next ? 0.7 + Math.sin(time * 4) * 0.25 : 0.55;
      }
    });
    return hit;
  }

  /** Marks everything done (restoring a save). */
  clear() {
    for (const r of this.list) { r.passed = true; r.fade = 1; r.mesh.visible = false; }
    this.passed = this.count;
    this.last = this.count - 1;
  }
}

// --- landing pads ---------------------------------------------------------------------------------------

export class PadLights {
  /**
   * A ring of lamp studs where the roll ends, and a line of floating approach lights out along the glide
   * path that pulse toward the pad, so you can see where to come in from a long way off.
   */
  constructor(pad, world, glowSprite) {
    this.group = new Group();
    const lamp = new MeshBasicMaterial({ color: new Color(3.2, 2.2, 1.1) });
    const stud = new SphereGeometry(0.13, 8, 6);
    const c = pad.stop;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const x = c.x + Math.cos(a) * 4.2, z = c.z + Math.sin(a) * 4.2;
      const g = world.groundAt(x, z, c.y + 3);
      const m = new Mesh(stud, lamp);
      m.position.set(x, (g ? g.y : c.y) + 0.1, z);
      this.group.add(m);
    }
    this.approach = [];
    for (let i = 0; i < 7; i++) {
      const d = 16 + i * 26;
      const s = glowSprite(0xffc27a, 3.4, 0);
      s.position.copy(pad.touch).addScaledVector(pad.dir, -d).addScaledVector(UP, 1.5 + d / 6);
      this.group.add(s);
      this.approach.push(s);
    }
    this.level = 1;
  }

  update(time, level = 1) {
    // A "rabbit": a bright pulse runs down the line toward the pad every 1.8 s.
    const n = this.approach.length;
    const head = (time % 1.8) / 1.8 * (n + 2);
    this.approach.forEach((s, i) => {
      const k = n - 1 - i;
      const pulse = Math.max(0, 1 - Math.abs(head - k) * 0.9);
      s.material.opacity = (0.28 + pulse * 0.7) * level;
    });
  }
}

// --- small props --------------------------------------------------------------------------------------------

function box(w, h, d, mat, x, y, z) {
  const m = new Mesh(new BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function cyl(r, h, mat, x, y, z, seg = 12) {
  const m = new Mesh(new CylinderGeometry(r, r, h, seg), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

let paperMat = null;
let bookMat = null;
let wingMat = null;

/** Builds a prop. Origin at its base; it faces -Z. Returns { group, top (height of where things rest) }. */
export function buildProp(kind, M, atmo) {
  paperMat ??= atmo.patch(new MeshStandardMaterial({ color: 0xe6dcc6, roughness: 0.95 }));
  bookMat ??= atmo.patch(new MeshStandardMaterial({ color: 0x7a3328, roughness: 0.8 }));
  wingMat ??= atmo.patch(new MeshStandardMaterial({ color: 0xf0e8dc, roughness: 0.35 }));
  const g = new Group();
  let top = 1;
  if (kind === 'bench') {
    g.add(box(2.4, 0.1, 0.9, M.wood, 0, 0.92, 0));
    for (const [x, z] of [[-1.1, -0.38], [1.1, -0.38], [-1.1, 0.38], [1.1, 0.38]]) g.add(box(0.08, 0.9, 0.08, M.woodDark, x, 0.45, z));
    g.add(box(0.34, 0.06, 0.25, bookMat, -0.3, 1.0, 0));
    g.add(cyl(0.06, 0.12, M.metal, 0.55, 1.03, 0.15, 8));
    g.add(box(0.6, 0.04, 0.4, M.metal, 0.6, 0.99, -0.2));
    top = 1.0;
  } else if (kind === 'papers') {
    g.add(box(1.2, 0.7, 0.8, M.wood, 0, 0.35, 0));
    g.add(box(0.5, 0.16, 0.34, M.dark, -0.2, 0.78, 0));
    for (const x of [-0.33, -0.07]) {
      const reel = cyl(0.11, 0.03, M.metal, x, 0.88, 0, 14);
      g.add(reel);
    }
    [[0.35, 0.1, 0.3], [0.3, -0.15, -0.5], [0.45, 0.05, 0.9]].forEach(([x, z, r]) => {
      const p = box(0.22, 0.012, 0.3, paperMat, x, 0.71, z);
      p.rotation.y = r;
      g.add(p);
    });
    top = 0.9;
  } else if (kind === 'crate' || kind === 'crate-wings' || kind === 'crate-vanes') {
    g.add(box(1.3, 0.85, 0.9, M.wood, 0, 0.425, 0));
    for (const x of [-0.5, 0.5]) g.add(box(0.08, 0.87, 0.92, M.woodDark, x, 0.425, 0));
    if (kind === 'crate') {
      // Stabilisers: two small copper fins.
      for (const x of [-0.22, 0.22]) g.add(box(0.04, 0.3, 0.42, M.copper, x, 1.0, 0));
    } else if (kind === 'crate-wings') {
      const tip = box(1.9, 0.05, 0.3, wingMat, 0, 0.9, 0);
      tip.rotation.y = 0.2;
      g.add(tip);
      g.add(box(0.06, 0.06, 0.24, M.copper, 0.93, 0.9, 0.2));
    } else {
      for (const r of [-0.35, 0.35]) {
        const v = box(0.6, 0.03, 0.18, M.copper, 0, 0.95, r * 0.6);
        v.rotation.z = r;
        g.add(v);
      }
    }
    top = 1.0;
  } else if (kind === 'musicbox') {
    g.add(box(0.9, 0.62, 0.7, M.stone, 0, 0.31, 0));
    g.add(box(0.38, 0.22, 0.26, M.brass, 0, 0.73, 0));
    g.add(cyl(0.015, 0.25, M.brass, 0.12, 0.92, 0.1, 5));
    top = 0.85;
  } else if (kind === 'tin') {
    g.add(cyl(0.16, 0.2, M.metal, 0, 0.1, 0, 14));
    g.add(cyl(0.17, 0.03, M.rust, 0, 0.21, 0, 14));
    top = 0.25;
  } else if (kind === 'stand') {
    g.add(cyl(0.07, 1.05, M.metal, 0, 0.52, 0, 6));
    const board = box(0.55, 0.04, 0.38, M.woodDark, 0, 1.08, 0);
    board.rotation.x = -0.45;
    g.add(board);
    g.add(box(0.3, 0.03, 0.22, paperMat, 0, 1.11, -0.01));
    top = 1.12;
  } else if (kind === 'plinth') {
    g.add(cyl(0.55, 0.95, M.stone, 0, 0.475, 0, 18));
    g.add(cyl(0.62, 0.1, M.stoneDark, 0, 0.96, 0, 18));
    top = 1.0;
  }
  return { group: g, top };
}

/** A soft, slowly breathing glint over something you can use; it goes out once it has been used. */
export class Glint {
  constructor(glowSprite, position, color = 0xfff0d8) {
    this.sprite = glowSprite(color, 1.8, 0.7);
    this.sprite.position.copy(position);
    this.phase = Math.random() * 6.28;
    this.on = true;
  }

  update(time) {
    this.sprite.visible = this.on;
    if (this.on) this.sprite.material.opacity = 0.45 + Math.sin(time * 2.4 + this.phase) * 0.25;
  }
}

/** A weathered, nose-down copy of the glider for the hidden wreck. */
export function wreckOf(gliderGroup, atmo) {
  const w = gliderGroup.clone(true);
  w.traverse((o) => {
    if (o.userData.pilot) o.visible = false;
    if (!o.isMesh) return;
    // A cloned material loses its fog patch: give it back.
    const m = o.material.isShaderMaterial ? o.material.clone() : atmo.patch(o.material.clone());
    if (m.color) m.color.multiplyScalar(m.isMeshBasicMaterial ? 0.02 : 0.5);
    if (m.emissive) m.emissive.setScalar(0);
    o.material = m;
  });
  w.position.set(0, 0, 0);
  w.quaternion.identity();
  return w;
}
