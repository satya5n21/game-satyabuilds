// The orbital track: a closed spline around the Earth sampled into arc-length frames
// (position, tangent, up, side, lateral curvature), and the meshes built from those frames.
import * as THREE from 'three';

export const HALF_WIDTH = 20;
const N = 2400;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
const bump = (u, a, b, r) => smooth(a, a + r, u) * (1 - smooth(b - r, b, u));

// Named sections. u is the fraction of the lap.
export const SECTIONS = [
  { start: 0.17, end: 0.33, name: 'Planet Wall', sub: 'Banked on its side', color: '#ffb340', tint: [1.0, 0.55, 0.15] },
  { start: 0.47, end: 0.56, name: 'Corkscrew', sub: 'Full barrel roll', color: '#ff4fd8', tint: [1.0, 0.25, 0.85] },
  { start: 0.68, end: 0.84, name: 'Inversion', sub: 'Earth overhead', color: '#6dff9e', tint: [0.3, 1.0, 0.55] },
];
const BASE_TINT = [0.2, 0.8, 1.0];

// Roll of the road around its tangent. By default the road faces straight away from the
// planet, so the Earth's horizon curves across the lower screen under the glass road. The
// sections roll it on its side (the planet becomes a wall), spin it, and flip it overhead.
function twist(u) {
  const base = -Math.PI / 2;
  return (
    base +
    (-0.05 - base) * bump(u, 0.17, 0.33, 0.045) -
    Math.PI * 2 * smooth(0.478, 0.552, u) +
    (Math.PI / 2 - base) * bump(u, 0.68, 0.84, 0.05)
  );
}

function sectionTint(u) {
  const out = [...BASE_TINT];
  for (const s of SECTIONS) {
    const w = bump(u, s.start - 0.01, s.end + 0.01, 0.015);
    for (let k = 0; k < 3; k++) out[k] = out[k] * (1 - w) + s.tint[k] * w;
  }
  return out;
}

export class Track {
  constructor() {
    const pts = [];
    const M = 72;
    for (let i = 0; i < M; i++) {
      const t = (i / M) * Math.PI * 2;
      const r = 1125 + 38 * Math.sin(3 * t + 0.6) + 14 * Math.sin(7 * t + 1.3);
      const y = 120 * Math.sin(2 * t + 0.3) + 55 * Math.sin(5 * t + 2.0) + 22 * Math.sin(9 * t + 0.7);
      pts.push(new THREE.Vector3(r * Math.cos(t), y, r * Math.sin(t)));
    }
    const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
    curve.arcLengthDivisions = 8000;
    this.curve = curve;
    this.length = curve.getLength();
    this.ds = this.length / N;
    this.N = N;
    this.P = new Float32Array(N * 3);
    this.T = new Float32Array(N * 3);
    this.U = new Float32Array(N * 3);
    this.S = new Float32Array(N * 3);
    this.K = new Float32Array(N);
    this.tint = new Float32Array(N * 3);

    const p = new THREE.Vector3();
    const t = new THREE.Vector3();
    const up0 = new THREE.Vector3();
    const side0 = new THREE.Vector3();
    const up = new THREE.Vector3();
    const side = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      const u = i / N;
      curve.getPointAt(u, p);
      curve.getTangentAt(u, t).normalize();
      up0.set(0, 1, 0).addScaledVector(t, -t.y).normalize();
      side0.crossVectors(t, up0);
      const phi = twist(u);
      up.copy(up0).multiplyScalar(Math.cos(phi)).addScaledVector(side0, Math.sin(phi)).normalize();
      side.crossVectors(t, up).normalize();
      p.toArray(this.P, i * 3);
      t.toArray(this.T, i * 3);
      up.toArray(this.U, i * 3);
      side.toArray(this.S, i * 3);
      this.tint.set(sectionTint(u), i * 3);
    }
    // Lateral curvature: how fast the tangent swings toward the road's own right-hand side.
    const raw = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = ((i - 1 + N) % N) * 3;
      const b = ((i + 1) % N) * 3;
      const c = i * 3;
      const dx = (this.T[b] - this.T[a]) / (2 * this.ds);
      const dy = (this.T[b + 1] - this.T[a + 1]) / (2 * this.ds);
      const dz = (this.T[b + 2] - this.T[a + 2]) / (2 * this.ds);
      raw[i] = dx * this.S[c] + dy * this.S[c + 1] + dz * this.S[c + 2];
    }
    const W = 8;
    for (let i = 0; i < N; i++) {
      let s = 0;
      for (let j = -W; j <= W; j++) s += raw[(i + j + N) % N];
      this.K[i] = s / (2 * W + 1);
    }

    this.pads = [
      [0.07, -8], [0.12, 9], [0.25, 0], [0.38, -10], [0.42, 10], [0.6, 0],
      [0.74, -7], [0.79, 7], [0.9, 9], [0.955, -9],
    ].map(([u, x]) => ({ d: u * this.length, x }));
  }

  makeFrame() {
    return { p: new THREE.Vector3(), t: new THREE.Vector3(), u: new THREE.Vector3(), s: new THREE.Vector3(), k: 0, tint: [0, 0, 0] };
  }

  sample(d, o) {
    const L = this.length;
    const f = ((((d % L) + L) % L) / this.ds);
    const i0 = Math.floor(f) % N;
    const i1 = (i0 + 1) % N;
    const a = f - Math.floor(f);
    const b = 1 - a;
    const j0 = i0 * 3;
    const j1 = i1 * 3;
    const P = this.P, T = this.T, U = this.U, S = this.S;
    o.p.set(P[j0] * b + P[j1] * a, P[j0 + 1] * b + P[j1 + 1] * a, P[j0 + 2] * b + P[j1 + 2] * a);
    o.t.set(T[j0] * b + T[j1] * a, T[j0 + 1] * b + T[j1 + 1] * a, T[j0 + 2] * b + T[j1 + 2] * a).normalize();
    o.u.set(U[j0] * b + U[j1] * a, U[j0 + 1] * b + U[j1 + 1] * a, U[j0 + 2] * b + U[j1 + 2] * a).normalize();
    o.s.crossVectors(o.t, o.u).normalize();
    o.k = this.K[i0] * b + this.K[i1] * a;
    o.tint[0] = this.tint[j0];
    o.tint[1] = this.tint[j0 + 1];
    o.tint[2] = this.tint[j0 + 2];
    return o;
  }

  // Signed shortest distance from b to a along the loop.
  wrap(dd) {
    const L = this.length;
    dd = ((dd % L) + L) % L;
    return dd > L / 2 ? dd - L : dd;
  }

  lapFraction(d) {
    const L = this.length;
    return (((d % L) + L) % L) / L;
  }

  build(scene) {
    const group = new THREE.Group();
    scene.add(group);
    this.uniforms = { time: { value: 0 }, L: { value: this.length } };
    group.add(this._road());
    group.add(this._walls());
    group.add(this._rings());
    group.add(this._startGate());
    group.add(this._pads());
    this.group = group;
    return group;
  }

  update(time) {
    this.uniforms.time.value = time;
  }

  _road() {
    const AC = 10;
    const rows = N + 1;
    const pos = new Float32Array(rows * (AC + 1) * 3);
    const uv = new Float32Array(rows * (AC + 1) * 2);
    const tint = new Float32Array(rows * (AC + 1) * 3);
    const idx = [];
    for (let r = 0; r < rows; r++) {
      const i = r % N;
      for (let c = 0; c <= AC; c++) {
        const x = (c / AC) * 2 - 1;
        const v = (r * (AC + 1) + c);
        for (let k = 0; k < 3; k++) {
          pos[v * 3 + k] = this.P[i * 3 + k] + this.S[i * 3 + k] * x * HALF_WIDTH;
          tint[v * 3 + k] = this.tint[i * 3 + k];
        }
        uv[v * 2] = c / AC;
        uv[v * 2 + 1] = r * this.ds;
      }
    }
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < AC; c++) {
        const a = r * (AC + 1) + c;
        const b = a + AC + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec3 tint;
        varying vec2 vUv;
        varying vec3 vTint;
        void main(){
          vUv = uv; vTint = tint;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float time;
        uniform float L;
        varying vec2 vUv;
        varying vec3 vTint;
        float gridLine(float v, float w){
          float g = abs(fract(v - 0.5) - 0.5) / max(fwidth(v), 1e-4);
          return 1.0 - min(g / w, 1.0);
        }
        void main(){
          float x = vUv.x;
          float along = vUv.y;
          float ax = abs(x - 0.5) * 2.0;
          vec3 base = vec3(0.01, 0.018, 0.04) + vTint * 0.012;
          float cross = gridLine(along / 10.0, 1.0);
          float lanes = gridLine(x * 6.0, 1.0) * step(ax, 0.9);
          float hexish = gridLine(along / 2.5 + floor(x * 24.0) * 0.5, 1.0) * 0.18;
          float edge = smoothstep(0.88, 0.985, ax);
          float edgeLine = smoothstep(0.955, 0.97, ax) * (1.0 - smoothstep(0.985, 1.0, ax));
          float center = (1.0 - smoothstep(0.004, 0.012, abs(x - 0.5))) * step(0.5, fract(along / 14.0));
          float pulse = pow(1.0 - fract(along / 240.0 - time * 0.45), 10.0) * (1.0 - ax * 0.6);
          vec3 glow = vTint * (cross * 0.22 + lanes * 0.18 + hexish + edge * 0.6 + edgeLine * 2.6 + center * 0.6 + pulse * 0.35);
          vec3 col = base + glow;
          // Start / finish chequers
          if (along < 7.0) {
            float chk = mod(floor(x * 16.0) + floor(along / 2.333), 2.0);
            col = mix(col, vec3(1.6) * chk + vec3(0.02), 0.85);
          }
          float alpha = mix(0.5, 0.95, max(edge, max(cross, lanes) * 0.6));
          gl_FragColor = vec4(col, alpha);
        }`,
      side: THREE.DoubleSide,
      transparent: true,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    return mesh;
  }

  _walls() {
    const rows = N + 1;
    const H = 2.4;
    const verts = rows * 4;
    const pos = new Float32Array(verts * 3);
    const uv = new Float32Array(verts * 2);
    const tint = new Float32Array(verts * 3);
    const idx = [];
    for (let r = 0; r < rows; r++) {
      const i = r % N;
      for (let side = 0; side < 2; side++) {
        const x = side === 0 ? -HALF_WIDTH : HALF_WIDTH;
        for (let h = 0; h < 2; h++) {
          const v = r * 4 + side * 2 + h;
          for (let k = 0; k < 3; k++) {
            pos[v * 3 + k] = this.P[i * 3 + k] + this.S[i * 3 + k] * x + this.U[i * 3 + k] * h * H;
            tint[v * 3 + k] = this.tint[i * 3 + k];
          }
          uv[v * 2] = r * this.ds;
          uv[v * 2 + 1] = h;
        }
      }
    }
    for (let r = 0; r < N; r++) {
      for (let side = 0; side < 2; side++) {
        const a = r * 4 + side * 2;
        const b = a + 4;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec3 tint;
        varying vec2 vUv;
        varying vec3 vTint;
        varying float vDist;
        void main(){
          vUv = uv; vTint = tint;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vDist = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float time;
        varying vec2 vUv;
        varying vec3 vTint;
        varying float vDist;
        void main(){
          float h = vUv.y;
          float along = vUv.x;
          float near = 1.0 - smoothstep(30.0, 260.0, vDist);
          float body = pow(1.0 - h, 3.0) * 0.12 * near;
          float top = smoothstep(0.86, 0.95, h) * (1.0 - smoothstep(0.97, 1.0, h));
          float dash = smoothstep(0.55, 0.6, fract(along / 9.0 - time * 1.4)) * (1.0 - smoothstep(0.85, 0.9, fract(along / 9.0 - time * 1.4)));
          float hexes = smoothstep(0.45, 0.5, abs(fract(along / 1.6) - 0.5)) * 0.08;
          float far = 1.0 - smoothstep(200.0, 1500.0, vDist) * 0.75;
          vec3 col = vTint * (body + top * 1.8 * far + (dash * 0.2 * (1.0 - h) + hexes) * near);
          gl_FragColor = vec4(col, 1.0);
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    return mesh;
  }

  _rings() {
    const geo = new THREE.TorusGeometry(27, 0.42, 6, 6);
    geo;
    const spacing = 300;
    const count = Math.floor((this.length - 120) / spacing);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const f = this.makeFrame();
    const m = new THREE.Matrix4();
    const col = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const d = 150 + i * spacing;
      this.sample(d, f);
      const left = f.s.clone().negate();
      m.makeBasis(left, f.u, f.t);
      m.setPosition(f.p.clone().addScaledVector(f.u, 5));
      mesh.setMatrixAt(i, m);
      col.setRGB(f.tint[0] * 2.2, f.tint[1] * 2.2, f.tint[2] * 2.2);
      mesh.setColorAt(i, col);
    }
    mesh.frustumCulled = false;
    return mesh;
  }

  _startGate() {
    const g = new THREE.Group();
    const f = this.makeFrame();
    this.sample(0, f);
    const m = new THREE.Matrix4().makeBasis(f.s.clone().negate(), f.u, f.t);
    g.quaternion.setFromRotationMatrix(m);
    g.position.copy(f.p).addScaledVector(f.u, 6);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(31, 1.3, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0x9aa7b8, metalness: 0.8, roughness: 0.3, emissive: 0x111822 }),
    );
    g.add(ring);
    const glow = new THREE.Mesh(
      new THREE.TorusGeometry(29.5, 0.35, 6, 6),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 2.5, 2.5), toneMapped: false }),
    );
    g.add(glow);

    // Banner across the top of the gate
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 128;
    const x = c.getContext('2d');
    x.fillStyle = '#05080f';
    x.fillRect(0, 0, 1024, 128);
    for (let i = 0; i < 32; i++) {
      x.fillStyle = (i % 2) ? '#ffffff' : '#05080f';
      x.fillRect(i * 32, 0, 32, 16);
      x.fillStyle = (i % 2) ? '#05080f' : '#ffffff';
      x.fillRect(i * 32, 112, 32, 16);
    }
    x.fillStyle = '#38d6ff';
    x.font = 'italic 900 64px Segoe UI, system-ui, sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText('SPACE RACER  ·  ORBITAL GRAND PRIX', 512, 66);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 5),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, color: new THREE.Color(1.4, 1.4, 1.4) }),
    );
    banner.position.set(0, 22, 0);
    banner.rotation.y = Math.PI; // readable when approaching (looking along +Z)
    g.add(banner);
    return g;
  }

  _pads() {
    const g = new THREE.Group();
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float time;
        varying vec2 vUv;
        void main(){
          vec2 uv = vUv;
          float v = fract(uv.y * 3.0 + abs(uv.x - 0.5) * 1.6 - time * 2.4);
          float chev = smoothstep(0.0, 0.08, v) * (1.0 - smoothstep(0.35, 0.45, v));
          float border = max(smoothstep(0.44, 0.5, abs(uv.x - 0.5)), smoothstep(0.46, 0.5, abs(uv.y - 0.5)));
          float fade = smoothstep(0.0, 0.15, uv.y) * smoothstep(1.0, 0.85, uv.y);
          vec3 col = vec3(1.0, 0.55, 0.12) * (chev * 2.4 * fade + border * 1.2 + 0.12);
          gl_FragColor = vec4(col, 1.0);
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const geo = new THREE.PlaneGeometry(10, 16);
    geo.rotateX(-Math.PI / 2); // lie flat: plane +Y becomes the road's up, uv.y runs forward
    const f = this.makeFrame();
    const m = new THREE.Matrix4();
    for (const pad of this.pads) {
      this.sample(pad.d + 8, f);
      const mesh = new THREE.Mesh(geo, mat);
      m.makeBasis(f.s.clone().negate(), f.u, f.t);
      mesh.quaternion.setFromRotationMatrix(m);
      mesh.position.copy(f.p).addScaledVector(f.s, pad.x).addScaledVector(f.u, 0.12);
      // After rotateX(-90deg) the plane's uv.y points along -Z; flip so chevrons point forward.
      mesh.rotateY(Math.PI);
      g.add(mesh);
    }
    return g;
  }
}
