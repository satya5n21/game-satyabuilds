// What the player plays with: stars to catch, rails to ride, barriers to dodge and iris doors to
// pulse through. All placed by the same path shaders as the station.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mod } from './chart.js';
import { ANGLE, FACET, R, bentGlow, bentMaterial, hoop, instanced, model, part } from './bend.js';

export const RIDE = 0.95; // how high the ship floats above the glass
const c = (hex) => new THREE.Color(hex);
const FAR = '104.0, 78.0'; // distances over which pieces pop up
const PASSED = 0.3; // how far behind the ship a star is when it counts as passed

/**
 * A long row of instances sorted by distance, of which only the stretch near the ship is uploaded.
 * attrs: { name: [array, size] }, all sharing the row's order.
 */
class Row {
  constructor(where, attrs, count) {
    this.where = where;
    this.attrs = attrs;
    this.count = count;
    this.meshes = [];
    this.from = this.to = -1;
    this.dirty = true;
  }

  mesh(base, material) {
    const room = Math.min(this.count, 160);
    const own = Object.fromEntries(Object.entries(this.attrs).map(([k, [, size]]) => [k, [new Float32Array(room * size), size, true]]));
    const m = instanced(base, own, 0, material);
    m.userData.room = room;
    this.meshes.push(m);
    return m;
  }

  show(near, far) {
    let from = this.from < 0 || this.where[Math.max(0, this.from - 1)] >= near ? 0 : this.from;
    while (from < this.count && this.where[from] < near) from++;
    let to = Math.max(from, 0);
    while (to < this.count && this.where[to] < far) to++;
    if (from === this.from && to === this.to && !this.dirty) return;
    this.from = from;
    this.to = to;
    this.dirty = false;
    for (const m of this.meshes) {
      const n = Math.min(to - from, m.userData.room);
      m.geometry.instanceCount = n;
      m.visible = n > 0;
      for (const [k, [all, size]] of Object.entries(this.attrs)) {
        const a = m.geometry.attributes[k];
        a.array.set(all.subarray(from * size, (from + n) * size));
        a.needsUpdate = true;
      }
    }
  }
}

export class Pieces {
  constructor(shared) {
    this.shared = shared;
    this.group = new THREE.Group();
    this.star = starShape();
    this.barrier = barrierShape();
    this.frame = hoop([[-0.36, -0.34], [-0.36, 0.34], [-0.1, 0.62], [0.62, 0.62], [0.62, -0.62], [-0.1, -0.62]].reverse());
    this.door = doorShape();
    this._materials();
  }

  _materials() {
    const { shared } = this;
    const place = `attribute vec2 iAt; attribute float iGone; attribute vec3 iCol;`;
    this.starMat = bentMaterial(shared, {
      params: { roughness: 0.16, metalness: 0 },
      vars: 'varying vec3 vCol; varying vec3 vL; varying float vDull;', pars: place,
      // iGone: 0 ahead, 1 caught, and below 0 a missed star, which goes dark and drops beside the ship.
      vertex: `vCol = iCol; vL = p; float lost = clamp(-iGone, 0.0, 1.0); vDull = smoothstep(0.02, 0.3, lost);
        float z = iGone < 0.0 ? uDist - ${PASSED} + 3.2 * lost * (1.0 - lost * 0.6) : iAt.x; vAhead = z - uDist;
        float s = (1.0 - max(iGone, 0.0)) * smoothstep(${FAR}, vAhead) * (1.0 + 0.16 * uBeat) * (1.0 + max(vAhead, 0.0) * 0.007);
        s *= 1.0 - smoothstep(0.6, 1.0, lost);
        float a = 0.75 * sin(uTime * 2.6 + iAt.x * 0.25);
        p *= s; p.xy = spin(p.xy, lost * 2.6); n.xy = spin(n.xy, lost * 2.6); p.xz = spin(p.xz, a); n.xz = spin(n.xz, a);
        p.y -= ${(R - RIDE).toFixed(2)} + 0.55 * lost * lost; p.xy = spin(p.xy, iAt.y); n.xy = spin(n.xy, iAt.y); bend(p, n, z);`,
      color: `diffuseColor.rgb = mix(vCol, vec3(0.3, 0.31, 0.35), vDull);`,
      // Bright from inside, brightest at the heart, so a star reads against any planet.
      glow: `float heart = smoothstep(0.75, 0.0, length(vL.xy)); totalEmissiveRadiance += vCol * (0.62 + 0.75 * heart + 0.25 * uBeat) * (1.0 - vDull) + vec3(0.1, 0.105, 0.125) * vDull;`,
    });
    this.poolMat = bentGlow(shared, {
      vars: 'varying vec3 vCol; varying vec2 vP;', pars: place,
      vertex: `vCol = iCol; vP = p.xz; vAhead = iAt.x - uDist; float s = (iGone < 0.0 ? 0.0 : 1.0 - iGone) * smoothstep(${FAR}, vAhead);
        p = vec3(p.x * 1.15 * s, -${(R - 0.05).toFixed(2)}, p.z * 1.9 * s); p.xy = spin(p.xy, iAt.y); bend(p, n, iAt.x);`,
      fragment: `void main() { float r = length(vP); gl_FragColor = vec4(vCol * (smoothstep(1.0, 0.0, r) * 0.42 + smoothstep(0.1, 0.0, abs(r - 0.82)) * 0.75), 1.0); }`,
    });

    this.barrierMat = bentMaterial(shared, {
      params: { vertexColors: true, roughness: 0.35 },
      vars: 'varying vec3 vL; varying vec4 vMat;', pars: `${place} attribute vec4 aMat;`,
      vertex: `vL = p; vMat = aMat; vAhead = iAt.x - uDist; 
        // Inflates as it comes near, and folds away once past, or it would fill the view beside the camera.
        float up = smoothstep(${FAR}, vAhead) * (1.0 - iGone) * smoothstep(-3.6, -0.7, vAhead);
        p.y *= up; p.xz *= sqrt(up); p.y -= ${(R - 0.02).toFixed(2)}; p.xy = spin(p.xy, iAt.y); n.xy = spin(n.xy, iAt.y); bend(p, n, iAt.x);`,
      color: `
        if (vMat.w > 0.5) { float x = vL.x * 0.95 + vL.y * 0.95 + (abs(vL.z) > 0.4 ? 0.0 : vL.z); float w = fwidth(x) + 0.001;
          diffuseColor.rgb = mix(vec3(0.86, 0.05, 0.035), vec3(0.93, 0.93, 0.9), smoothstep(0.25 - w, 0.25 + w, abs(fract(x) - 0.5))); }`,
      surface: `roughnessFactor = vMat.x; metalnessFactor = vMat.y;`,
      glow: `totalEmissiveRadiance += diffuseColor.rgb * (vMat.w > 0.5 ? 0.24 : vMat.z * (0.35 + 1.4 * step(0.5, fract(uTime * 2.0 + vL.x * 0.2))));`,
    });

    this.frameMat = bentMaterial(shared, {
      params: { roughness: 0.3, metalness: 0.2 },
      vars: 'varying vec3 vCol; varying vec3 vL;', pars: place,
      vertex: `vCol = iCol; vL = p; vAhead = iAt.x - uDist; bend(p, n, iAt.x);`,
      color: `float seg = atan(vL.x, -vL.y) / ${ANGLE.toFixed(6)} * 4.0; float lamp = smoothstep(0.32, 0.26, abs(fract(seg) - 0.5)) * step(abs(vL.z), 0.26) * step(length(vL.xy), 5.2);
        float chev = smoothstep(0.02, 0.0, abs(fract(seg * 0.5 + vL.z * 0.6) - 0.5) - 0.25);
        diffuseColor.rgb = mix(vec3(0.03, 0.035, 0.045), vCol, abs(vL.z) > 0.3 ? chev : 0.0);`,
      glow: `totalEmissiveRadiance += vCol * lamp * (1.4 + 2.2 * uBeat);`,
    });
    this.doorMat = bentGlow(shared, {
      vars: 'varying vec3 vCol; varying vec2 vP; varying vec2 vB; varying float vGone;', pars: `${place} attribute vec3 aBlade;`,
      vertex: `vCol = iCol; vP = p.xy; vB = aBlade.xy; vGone = iGone; vAhead = iAt.x - uDist;
        // Each blade swings about its corner of the frame and slides out, like a camera iris.
        vec2 corner = vec2(sin(aBlade.z), -cos(aBlade.z)) * 5.4;
        float open = iGone * iGone * (3.0 - 2.0 * iGone);
        p.xy = corner + spin(p.xy - corner, open * 1.25) + normalize(corner) * open * 2.6;
        vP = p.xy; p.z += 0.08; bend(p, n, iAt.x);`,
      fragment: `void main() {
          if (length(vP) > 5.55) discard;
          float edge = min(vB.x, min(vB.y, 1.0 - vB.x - vB.y));
          float rim = smoothstep(0.035, 0.012, edge);
          float r = length(vP) / 5.2;
          float rings = smoothstep(0.32, 0.5, abs(fract(r * 3.0 - uTime * 0.9) - 0.5)) * (1.0 - vGone);
          vec3 col = vCol * (0.2 + 0.34 * rings + 0.12 * uBeat) + mix(vCol, vec3(1.0), 0.45) * rim * (0.9 + 0.8 * uBeat);
          float see = smoothstep(112.0, 88.0, vAhead) * smoothstep(-2.5, -0.5, vAhead + vGone * 0.0);
          float a = (0.42 + 0.2 * rings + 0.5 * rim) * (1.0 - 0.5 * vGone);
          gl_FragColor = vec4(col * see * (1.0 - 0.6 * vGone), a * see);
        }`,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });

    this.railMat = bentGlow(shared, {
      vars: 'varying vec3 vCol; varying vec2 vS;', pars: 'attribute vec3 iCol;',
      // position: side, angle round the tube, distance
      vertex: `vCol = iCol; vS = vec2(position.x, position.z); vAhead = position.z - uDist;
        p = vec3(position.x * (0.62 + 0.14 * uRide), -${(R - 0.4).toFixed(2)} - 0.12 * position.x * position.x, 0.0); p.xy = spin(p.xy, position.y); bend(p, n, position.z);`,
      fragment: `void main() {
          float e = abs(vS.x);
          float x = vS.y * 0.32 + e * 0.55; float w = fwidth(x) + 0.001;
          float chev = smoothstep(0.27 - w, 0.27 + w, abs(fract(x) - 0.5));
          float edge = smoothstep(0.74, 0.82, e) * smoothstep(1.0, 0.96, e);
          float see = smoothstep(116.0, 86.0, vAhead) * smoothstep(-9.0, -3.0, vAhead);
          vec3 col = vCol * (0.42 + 0.35 * chev * (0.5 + uRide)) + mix(vCol, vec3(1.0), 0.4) * edge * (1.1 + 0.9 * uRide);
          gl_FragColor = vec4(col * see, (0.62 + 0.3 * edge) * see);
        }`,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
  }

  build(chart) {
    for (const m of this.group.children) m.geometry.dispose();
    this.group.clear();
    const at = (items, d, th) => [Float32Array.from(items.flatMap((x) => [d(x), th(x)])), 2];
    const col = (items, pick) => [Float32Array.from(items.flatMap((x) => c(chart.sections[x.sec].palette[pick]).toArray())), 3];
    const add = (mesh, order = 0, cast = false) => {
      mesh.renderOrder = order;
      mesh.castShadow = mesh.receiveShadow = cast;
      this.group.add(mesh);
      return mesh;
    };

    const { notes, gates } = chart;
    this.noteGone = new Float32Array(notes.length);
    this.seen = NaN;
    const noteAttrs = {
      iAt: at(notes, (n) => chart.dist(n.t), (n) => mod(n.lane) * ANGLE), iCol: col(notes, 'note'), iGone: [this.noteGone, 1],
    };
    this.notes = new Row(notes.map((n) => chart.dist(n.t)), noteAttrs, notes.length);
    add(this.notes.mesh(this.star, this.starMat), 0, true);
    add(this.notes.mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), this.poolMat), 4);

    const blocks = [];
    chart.rings.forEach((r, i) => r.lanes.forEach((l) => blocks.push({ d: chart.dist(r.t), l, i, sec: r.sec })));
    this.blockList = blocks;
    this.blockGone = new Float32Array(blocks.length);
    this.blocks = new Row(blocks.map((b) => b.d), { iAt: at(blocks, (b) => b.d, (b) => b.l * ANGLE), iCol: col(blocks, 'light'), iGone: [this.blockGone, 1] }, blocks.length);
    add(this.blocks.mesh(this.barrier, this.barrierMat), 0, true);

    this.gateGone = new Float32Array(gates.length);
    this.gateOpen = new Uint8Array(gates.length);
    const gateAttrs = { iAt: at(gates, (g) => chart.dist(g.t), () => 0), iCol: col(gates, 'note'), iGone: [this.gateGone, 1] };
    this.gates = new Row(gates.map((g) => chart.dist(g.t)), gateAttrs, gates.length);
    add(this.gates.mesh(this.frame, this.frameMat), 0, true);
    add(this.gates.mesh(this.door, this.doorMat), 6);
    this._rails(chart, add);
  }

  _rails(chart, add) {
    const pos = [];
    const cols = [];
    const idx = [];
    for (const r of chart.ribbons) {
      const n = Math.ceil((chart.dist(r.t1) - chart.dist(r.t0)) / 0.5);
      const tone = c(chart.sections[r.sec].palette.ribbon).toArray();
      const angleAt = (t) => {
        let a = r.nodes[0].lane;
        for (let k = 1; k < r.nodes.length; k++) {
          const x = Math.min(1, Math.max(0, (t - r.nodes[k].t + 0.2) / 0.32));
          a += (r.nodes[k].lane - r.nodes[k - 1].lane) * x * x * (3 - 2 * x);
        }
        return a * ANGLE;
      };
      const across = [-1, -0.5, 0, 0.5, 1];
      for (let i = 0; i <= n; i++) {
        const t = r.t0 + ((r.t1 - r.t0) * i) / n;
        const base = pos.length / 3;
        for (const x of across) {
          pos.push(x, angleAt(t), chart.dist(t));
          cols.push(...tone);
        }
        if (i < n) for (let k = 0; k < 4; k++) idx.push(base + k, base + k + 1, base + k + 5, base + k + 1, base + k + 6, base + k + 5);
      }
    }
    if (!idx.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('iCol', new THREE.Float32BufferAttribute(cols, 3));
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, this.railMat);
    mesh.frustumCulled = false;
    add(mesh, 5);
  }

  takeNote(i) {
    this.noteGone[i] = 1;
    this.notes.dirty = true;
  }

  breakBlock(ring, lane) {
    const i = this.blockList.findIndex((b) => b.i === ring && b.l === lane);
    if (i < 0) return;
    this.blockGone[i] = 1;
    this.blocks.dirty = true;
  }

  openGate(i) {
    this.gateOpen[i] = 1;
  }

  /** Stars the ship flies past without catching start to go dark at once. */
  _passStars(dt, dist) {
    const { where, from, to } = this.notes;
    const before = this.seen;
    this.seen = dist;
    const flying = dist - before < 20; // not a jump to another part of the song
    for (let i = Math.max(0, from); i < to; i++) {
      const gone = this.noteGone[i];
      const passing = flying && where[i] <= dist - PASSED && where[i] > before - PASSED;
      if (gone > 0 || (gone === 0 && !passing)) continue;
      const next = gone - Math.max(dt, 1e-3) / 0.6;
      this.noteGone[i] = next <= -1 ? 1 : next;
      this.notes.dirty = true;
    }
  }

  step(dt, dist) {
    this._passStars(dt, dist);
    this.gateOpen.forEach((open, i) => {
      if (!open || this.gateGone[i] >= 1) return;
      this.gateGone[i] = Math.min(1, this.gateGone[i] + dt / 0.17);
      this.gates.dirty = true;
    });
    this.notes.show(dist - 60, dist + 106); // far enough back to finish a missed star's fall
    this.blocks.show(dist - 10, dist + 106);
    this.gates.show(dist - 24, dist + 180);
  }
}

/** A puffy five-pointed star. */
function starShape() {
  const around = 50;
  const rings = 5;
  const pos = [];
  const idx = [];
  const edge = (a) => {
    const k = Math.abs((((a / (Math.PI * 2)) * 5) % 1) - 0.5) * 2; // 1 at a point, 0 in a notch
    return 0.42 + 0.34 * k ** 1.35 - 0.05 * k ** 6;
  };
  for (const s of [1, -1]) for (let r = 0; r <= rings; r++) for (let i = 0; i < around; i++) {
    const a = (i / around) * Math.PI * 2;
    const f = r / rings;
    const e = edge(a) * f;
    pos.push(Math.sin(a + Math.PI / 5) * e, -Math.cos(a + Math.PI / 5) * e, s * 0.3 * Math.sqrt(Math.max(0, 1 - f ** 2.4)));
  }
  const n = rings * around + around;
  for (const s of [0, 1]) for (let r = 0; r < rings; r++) for (let i = 0; i < around; i++) {
    const a = s * n + r * around + i;
    const b = s * n + r * around + ((i + 1) % around);
    if (s) idx.push(a, b, b + around, a, b + around, a + around);
    else idx.push(a, b + around, b, a, a + around, b + around);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Make sure the outside is the outside, whichever way the triangles came out.
  if (g.attributes.normal.getZ(around * 2) < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  return g;
}

/** A padded safety barrier on two feet, with a lamp on top. */
function barrierShape() {
  const w = FACET * 0.93;
  return model(
    part(new RoundedBoxGeometry(w * 2, 1.12, 0.86, 3, 0.2), '#ffffff', { rough: 0.32, wave: 1, at: [0, 0.86, 0] }),
    [-1, 1].map((s) => part(new RoundedBoxGeometry(0.34, 0.5, 1.15, 2, 0.1), '#262c36', { rough: 0.6, at: [s * w * 0.62, 0.24, 0] })),
    [-1, 1].map((s) => part(new THREE.CylinderGeometry(0.13, 0.17, 0.2, 14), '#ff3b1f', { rough: 0.2, glow: 2.2, at: [s * w * 0.7, 1.5, 0] })),
  );
}

/** Eight overlapping blades that close the tube. aBlade: barycentric x, y and the hinge angle. */
function doorShape() {
  const pos = [];
  const blade = [];
  const far = R / Math.cos(ANGLE / 2) + 0.1;
  for (let k = 0; k < 8; k++) {
    const a = (k + 0.5) * ANGLE;
    const b = (k + 1.5) * ANGLE;
    pos.push(0, 0, 0, Math.sin(a) * far, -Math.cos(a) * far, 0, Math.sin(b) * far, -Math.cos(b) * far, 0);
    blade.push(0, 0, b, 1, 0, b, 0, 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aBlade', new THREE.Float32BufferAttribute(blade, 3));
  return g;
}
