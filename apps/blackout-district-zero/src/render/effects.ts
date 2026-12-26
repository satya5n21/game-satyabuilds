import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial,
  NormalBlending, PlaneGeometry, PointLight, Quaternion, type Scene, ShaderMaterial, Vector3,
} from 'three';
import { type V3, clamp01 } from '../core/math.ts';
import { SURFACES, type SurfaceId } from '../data/surfaces.ts';
import type { WeaponId } from '../data/weapons.ts';
import type { GameSim } from '../sim/game.ts';
import type { GameEvent } from '../sim/events.ts';
import { FOG_GLSL, type Shared, lit } from './materials.ts';
import { flashMaterial } from './viewmodel.ts';

const MAX = 420, CASINGS = 90, HOLES = 220, TRACERS = 48;

interface Bit { life: number; total: number; p: Vector3; v: Vector3; size: number; grow: number; color: Color; alpha: number; drag: number; gravity: number; kind: 0 | 1 | 2; spin: number; floor: number }
interface Casing { p: Vector3; v: Vector3; q: Quaternion; w: Vector3; life: number; shell: boolean; bounces: number }

/** Dust, sparks, blood mist, smoke, tracers, casings, bullet holes and enemy muzzle flashes. */
export class Effects {
  private bits: Bit[] = []; private soft: Cloud; private hot: Cloud;
  private casings: Casing[] = []; private casingMesh: InstancedMesh; private shellMesh: InstancedMesh; private nextCasing = 0;
  private holes: InstancedMesh; private nextHole = 0; private holeKind: InstancedBufferAttribute;
  private tracerGeo: InstancedBufferGeometry; private tracerPos: InstancedBufferAttribute; private tracerDir: InstancedBufferAttribute;
  private flashes: { mesh: Mesh; t: number }[] = []; private lights: { light: PointLight; t: number; power: number }[] = [];
  private g: GameSim | null = null;
  /** Called when a casing first touches the ground. */
  onCasing: (p: Vector3, shell: boolean, surface: SurfaceId) => void = () => {};

  constructor(scene: Scene, shared: Shared) {
    this.soft = new Cloud(false, shared); this.hot = new Cloud(true, shared);
    const root = new Group(); scene.add(root); root.add(this.soft.mesh, this.hot.mesh);
    const brass = lit(new MeshStandardMaterial({ color: 0xc09a4c, metalness: 0.9, roughness: 0.32 }), { light: 'object', shared }), hull = lit(new MeshStandardMaterial({ color: 0x8c221a, roughness: 0.6 }), { light: 'object', shared });
    this.casingMesh = new InstancedMesh(new CylinderGeometry(0.0048, 0.0052, 0.03, 7), brass, CASINGS); this.shellMesh = new InstancedMesh(new CylinderGeometry(0.0095, 0.0095, 0.062, 9), hull, CASINGS);
    for (const m of [this.casingMesh, this.shellMesh]) { m.instanceMatrix.setUsage(DynamicDrawUsage); m.frustumCulled = false; for (let i = 0; i < CASINGS; i++) m.setMatrixAt(i, HIDE); root.add(m); }

    const quad = new PlaneGeometry(1, 1); this.holeKind = new InstancedBufferAttribute(new Float32Array(HOLES * 2), 2); quad.setAttribute('aKind', this.holeKind);
    this.holes = new InstancedMesh(quad, holeMaterial(shared), HOLES); this.holes.frustumCulled = false; this.holes.renderOrder = 2;
    for (let i = 0; i < HOLES; i++) this.holes.setMatrixAt(i, HIDE);
    root.add(this.holes);

    this.tracerGeo = new InstancedBufferGeometry(); this.tracerGeo.setAttribute('position', new BufferAttribute(new Float32Array([0, -1, 0, 0, 1, 0, 1, 1, 0, 1, -1, 0]), 3)); this.tracerGeo.setIndex([0, 1, 2, 0, 2, 3]);
    this.tracerPos = new InstancedBufferAttribute(new Float32Array(TRACERS * 3), 3); this.tracerDir = new InstancedBufferAttribute(new Float32Array(TRACERS * 3), 3);
    this.tracerPos.setUsage(DynamicDrawUsage); this.tracerDir.setUsage(DynamicDrawUsage); this.tracerGeo.setAttribute('aPos', this.tracerPos); this.tracerGeo.setAttribute('aDir', this.tracerDir); this.tracerGeo.instanceCount = 0;
    const tracers = new Mesh(this.tracerGeo, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
      vertexShader: 'attribute vec3 aPos, aDir; varying vec2 vQ; void main() { vQ = position.xy; vec3 c = aPos + aDir * position.x; vec3 side = normalize(cross(aDir, c - cameraPosition)); float d = distance(c, cameraPosition); gl_Position = projectionMatrix * viewMatrix * vec4(c + side * position.y * (0.008 + d * 0.0007), 1.0); }',
      fragmentShader: 'varying vec2 vQ; void main() { float a = (1.0 - abs(vQ.y)) * vQ.x * vQ.x; gl_FragColor = vec4(vec3(1.0, 0.62, 0.28) * a * 5.0, 1.0); }',
    }));
    tracers.frustumCulled = false; root.add(tracers);

    for (let i = 0; i < 6; i++) { const m = new Mesh(new PlaneGeometry(1, 1), flashMaterial()); m.visible = false; root.add(m); this.flashes.push({ mesh: m, t: 0 }); }
    // Fixed number of lights, because adding one later would recompile every material.
    for (let i = 0; i < 3; i++) { const l = new PointLight(0xffa559, 0, 14, 1.7); scene.add(l); this.lights.push({ light: l, t: 0, power: 0 }); }
  }

  reset(): void {
    this.bits = []; this.casings = []; this.nextHole = 0;
    for (let i = 0; i < HOLES; i++) this.holes.setMatrixAt(i, HIDE);
    for (let i = 0; i < CASINGS; i++) { this.casingMesh.setMatrixAt(i, HIDE); this.shellMesh.setMatrixAt(i, HIDE); }
    for (const l of this.lights) l.t = 0;
    for (const f of this.flashes) f.t = 0;
    this.holes.instanceMatrix.needsUpdate = this.casingMesh.instanceMatrix.needsUpdate = this.shellMesh.instanceMatrix.needsUpdate = true;
  }

  /** Shows what is normally hidden, so shaders compile during loading. The next update hides it again. */
  showAll(): void { for (const f of this.flashes) f.mesh.visible = true; }

  private bit(b: Partial<Bit> & { p: Vector3; v: Vector3; life: number; size: number }): void {
    if (this.bits.length >= MAX) this.bits.shift();
    this.bits.push({ total: b.life, grow: 0, color: new Color(1, 1, 1), alpha: 1, drag: 1, gravity: 0, kind: 0, spin: 0, floor: -99, ...b });
  }

  light(p: Vector3, power: number, time = 0.05): void {
    const l = this.lights.reduce((a, b) => (b.t < a.t ? b : a));
    l.t = time; l.power = power; l.light.position.copy(p);
  }

  /** Player's own shot: light, smoke and a casing. */
  playerShot(muzzle: Vector3, dir: V3, weapon: WeaponId, quiet = false): void {
    const big = weapon === 'brack12' ? 1.7 : weapon === 'ar6' ? 1.1 : 0.75;
    this.light(muzzle, 9 * big * (quiet ? 0.12 : 1));
    for (let i = 0; i < 3 * big; i++) this.bit({ p: muzzle.clone().add(rnd(0.02)), v: new Vector3(dir.x, dir.y, dir.z).multiplyScalar(1.6 + Math.random() * 2.4).add(rnd(0.35)), life: 0.5 + Math.random() * 0.5, size: 0.07 * big, grow: 0.62 * big, color: new Color(0.42, 0.4, 0.38), alpha: 0.1, drag: 4, gravity: -0.25, spin: Math.random() * 6 });
  }

  eject(from: Vector3, right: V3, shell: boolean, base: V3): void {
    const i = this.nextCasing++ % CASINGS, r = (a: number, b: number): number => a + Math.random() * (b - a), k = r(1.5, 3.1);
    this.casings[i] = { p: from.clone(), v: new Vector3(right.x * k + base.x, r(1.2, 2.1), right.z * k + base.z).add(rnd(0.55)), q: new Quaternion().random(), w: rnd(26), life: 9, shell, bounces: 0 };
    (shell ? this.casingMesh : this.shellMesh).setMatrixAt(i, HIDE);
  }

  handle(e: GameEvent, muzzleOf: (id: number) => Vector3 | null): void {
    switch (e.type) {
      case 'shot': {
        if (e.actor === 0) return;
        const m = muzzleOf(e.actor) ?? new Vector3(e.pos.x, e.pos.y, e.pos.z), f = this.flashes.reduce((a, b) => (b.t < a.t ? b : a));
        f.t = 0.055; f.mesh.position.copy(m).addScaledVector(new Vector3(e.dir.x, e.dir.y, e.dir.z), 0.08); f.mesh.scale.setScalar((e.weapon === 'brack12' ? 0.95 : 0.62) * (0.8 + Math.random() * 0.5)); f.mesh.rotation.z = Math.random() * 6; f.mesh.visible = true;
        this.light(m, 7);
        this.bit({ p: m.clone(), v: new Vector3(e.dir.x, e.dir.y + 0.1, e.dir.z).multiplyScalar(1.5), life: 0.7, size: 0.09, grow: 0.7, color: new Color(0.42, 0.4, 0.38), alpha: 0.11, drag: 3 });
        if (this.g && e.weapon !== 'brack12') this.eject(m.clone().addScaledVector(new Vector3(e.dir.x, e.dir.y, e.dir.z), -0.5), { x: -e.dir.z, y: 0, z: e.dir.x }, false, { x: 0, y: 0, z: 0 });
        return;
      }
      case 'impact': this.impact(e); return;
      case 'hit': {
        const p = new Vector3(e.pos.x, e.pos.y, e.pos.z), d = new Vector3(e.dir.x, e.dir.y, e.dir.z);
        if (e.victim === 0) return;
        if (e.armoured) { for (let i = 0; i < 5; i++) this.bit({ p: p.clone(), v: d.clone().multiplyScalar(-2).add(rnd(2)), life: 0.25, size: 0.012, kind: 1, color: new Color(1, 0.75, 0.4), gravity: 6, drag: 2 }); }
        const n = e.armoured ? 3 : 7;
        for (let i = 0; i < n; i++) this.bit({ p: p.clone(), v: d.clone().multiplyScalar(i % 2 ? 1.6 : -0.7).add(rnd(0.7)), life: 0.35 + Math.random() * 0.3, size: 0.045, grow: 0.42, color: e.armoured ? new Color(0.2, 0.18, 0.15) : new Color(0.17, 0.012, 0.01), alpha: 0.42, drag: 4, gravity: 1.6, spin: Math.random() * 6 });
        return;
      }
      case 'glass': {
        const p = new Vector3(e.pos.x, e.pos.y, e.pos.z);
        for (let i = 0; i < 46; i++) this.bit({ p: p.clone().add(rnd(0.55)), v: rnd(1.5).addScaledVector(new Vector3(e.normal.x, 0, e.normal.z), (Math.random() - 0.5) * 2.5), life: 1.1 + Math.random() * 0.6, size: 0.012 + Math.random() * 0.022, kind: 2, color: new Color(0.62, 0.72, 0.74), gravity: 9.8, drag: 0.3, spin: Math.random() * 6, floor: e.pos.y - 3 });
        return;
      }
      case 'step': if (e.surface === 'dirt' || e.surface === 'gravel') this.bit({ p: new Vector3(e.pos.x, e.pos.y + 0.05, e.pos.z), v: rnd(0.3), life: 0.6, size: 0.1, grow: 0.4, color: new Color(0.25, 0.21, 0.16), alpha: 0.1, drag: 3 }); return;
      case 'target': this.bit({ p: new Vector3(e.pos.x, e.pos.y, e.pos.z + 0.05), v: new Vector3(0, 0, 0.1), life: 0.14, size: e.zone === 'centre' ? 0.3 : 0.16, kind: 1, color: e.zone === 'centre' ? new Color(1.6, 1.1, 0.4) : new Color(1, 0.9, 0.7) }); return;
    }
  }

  private impact(e: Extract<GameEvent, { type: 'impact' }>): void {
    const s = SURFACES[e.surface], p = new Vector3(e.pos.x, e.pos.y, e.pos.z), n = new Vector3(e.normal.x, e.normal.y, e.normal.z), dust = new Color(s.dust).multiplyScalar(0.55), scale = 0.55 + e.energy * 0.45;
    const refl = new Vector3(e.dir.x, e.dir.y, e.dir.z).reflect(n);
    if (s.hole !== 'glass') for (let i = 0; i < 4; i++) this.bit({ p: p.clone().addScaledVector(n, 0.02), v: n.clone().multiplyScalar(1 + Math.random() * 2.6).add(rnd(0.7)), life: 0.45 + Math.random() * 0.55, size: 0.045 * scale, grow: 0.65 * scale, color: dust, alpha: 0.34, drag: 4.5, gravity: 0.5, spin: Math.random() * 6 });
    const chips = s.hole === 'wood' ? 7 : s.hole === 'metal' ? 1 : 5;
    for (let i = 0; i < chips; i++) this.bit({ p: p.clone(), v: n.clone().multiplyScalar(1.5 + Math.random() * 3).add(rnd(1.6)), life: 0.6 + Math.random() * 0.4, size: 0.008 + Math.random() * 0.012, kind: 2, color: dust.clone().multiplyScalar(0.9 + Math.random() * 0.5), gravity: 9.8, drag: 0.6, spin: Math.random() * 6 });
    if (Math.random() < s.sparks) for (let i = 0; i < 7; i++) this.bit({ p: p.clone(), v: refl.clone().multiplyScalar(3 + Math.random() * 6).add(rnd(2.6)), life: 0.12 + Math.random() * 0.22, size: 0.011, kind: 1, color: new Color(2.2, 1.25, 0.5), gravity: 9.8, drag: 1.5 });
    if (e.dynamic || s.hole === 'none' || s.hole === 'glass') return;
    const i = this.nextHole++ % HOLES, size = (s.hole === 'metal' ? 0.075 : 0.12) * (0.75 + Math.random() * 0.4) * scale;
    const q = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), n).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.random() * 6.28));
    this.holes.setMatrixAt(i, new Matrix4().compose(p.addScaledVector(n, 0.004 + (i % 7) * 0.0002), q, new Vector3(size, size, size)));
    this.holeKind.setXY(i, s.hole === 'stone' ? 0 : s.hole === 'metal' ? 1 : 2, Math.random()); this.holeKind.needsUpdate = true; this.holes.instanceMatrix.needsUpdate = true;
  }

  update(g: GameSim, eye: Vector3, dt: number): void {
    this.g = g;
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i]; b.life -= dt;
      if (b.life <= 0) { this.bits[i] = this.bits[this.bits.length - 1]; this.bits.pop(); continue; }
      b.v.multiplyScalar(Math.exp(-b.drag * dt)); b.v.y -= b.gravity * dt; b.p.addScaledVector(b.v, dt); b.size += b.grow * dt * clamp01(b.life / b.total);
      if (b.kind === 2 && b.v.y < 0) { const f = g.world.ground(b.p.x, b.p.z, 0.02, b.p.y + 0.2); if (f && b.p.y < f.y + 0.01) { b.p.y = f.y + 0.01; b.v.set(b.v.x * 0.3, -b.v.y * 0.25, b.v.z * 0.3); } }
    }
    this.soft.fill(this.bits.filter((b) => b.kind !== 1), g, eye); this.hot.fill(this.bits.filter((b) => b.kind === 1), g, eye);

    const M = new Matrix4(), one = new Vector3(1, 1, 1);
    this.casings.forEach((c, i) => {
      if (c.life <= 0) return;
      c.life -= dt;
      if (c.life > 6 || c.bounces < 4) {
        c.v.y -= 9.8 * dt; c.p.addScaledVector(c.v, dt);
        const a = c.w.length() * dt; if (a > 1e-4) c.q.premultiply(new Quaternion().setFromAxisAngle(c.w.clone().normalize(), a));
        const f = g.world.ground(c.p.x, c.p.z, 0.01, c.p.y + 0.25);
        if (f && c.p.y < f.y + 0.006 && c.v.y < 0) {
          c.p.y = f.y + 0.006;
          if (c.bounces === 0) this.onCasing(c.p, c.shell, f.surface);
          c.bounces++; c.v.set(c.v.x * 0.5, -c.v.y * 0.32, c.v.z * 0.5); c.w.multiplyScalar(0.5);
          if (c.v.y < 0.25) { c.v.set(0, 0, 0); c.w.set(0, 0, 0); c.bounces = 4; c.q.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(Math.cos(i * 2.4), 0, Math.sin(i * 2.4))); }
        }
      }
      (c.shell ? this.shellMesh : this.casingMesh).setMatrixAt(i, c.life <= 0 ? HIDE : M.compose(c.p, c.q, one));
    });
    this.casingMesh.instanceMatrix.needsUpdate = this.shellMesh.instanceMatrix.needsUpdate = true;
    if (g.light) { const [r, gg, b] = g.light.sample(eye); for (const m of [this.casingMesh, this.shellMesh]) (m.material as ReturnType<typeof lit>).baked.value.setRGB(r, gg, b); }

    let n = 0;
    for (const p of g.projectiles) {
      if (!p.tracer || p.travelled < 3 || n >= TRACERS) continue;
      const l = Math.min(p.travelled - 2, 9), v = p.vel, s = Math.hypot(v.x, v.y, v.z);
      this.tracerPos.setXYZ(n, p.pos.x - (v.x / s) * l, p.pos.y - (v.y / s) * l, p.pos.z - (v.z / s) * l); this.tracerDir.setXYZ(n, (v.x / s) * l, (v.y / s) * l, (v.z / s) * l); n++;
    }
    this.tracerGeo.instanceCount = n; this.tracerPos.needsUpdate = this.tracerDir.needsUpdate = true;
    for (const f of this.flashes) { f.t -= dt; f.mesh.visible = f.t > 0; if (f.t > 0) f.mesh.lookAt(eye); }
    for (const l of this.lights) { l.t -= dt; l.light.intensity = l.t > 0 ? l.power : 0; }
  }
}

const HIDE = new Matrix4().makeScale(0, 0, 0);
const rnd = (s: number): Vector3 => new Vector3((Math.random() - 0.5) * 2 * s, (Math.random() - 0.5) * 2 * s, (Math.random() - 0.5) * 2 * s);

/** Camera-facing particles in one draw call. */
class Cloud {
  readonly mesh: Mesh; private geo = new InstancedBufferGeometry(); private a: InstancedBufferAttribute; private b: InstancedBufferAttribute; private c: InstancedBufferAttribute;
  constructor(hot: boolean, shared: Shared) {
    this.geo.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    const at = (n: number): InstancedBufferAttribute => { const x = new InstancedBufferAttribute(new Float32Array(MAX * n), n); x.setUsage(DynamicDrawUsage); return x; };
    this.a = at(4); this.b = at(4); this.c = at(2);
    this.geo.setAttribute('aPos', this.a); this.geo.setAttribute('aColor', this.b); this.geo.setAttribute('aMisc', this.c); this.geo.instanceCount = 0;
    this.mesh = new Mesh(this.geo as BufferGeometry, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: hot ? AdditiveBlending : NormalBlending, uniforms: { ...shared },
      vertexShader: 'attribute vec4 aPos, aColor; attribute vec2 aMisc; varying vec2 vQ; varying vec4 vC; varying float vK; varying vec3 vW; void main() { float s = sin(aMisc.x), c = cos(aMisc.x); vQ = position.xy; vC = aColor; vK = aMisc.y; vec4 m = viewMatrix * vec4(aPos.xyz, 1.0); vW = aPos.xyz; m.xy += mat2(c, s, -s, c) * position.xy * aPos.w; gl_Position = projectionMatrix * m; }',
      fragmentShader: `varying vec2 vQ; varying vec4 vC; varying float vK; varying vec3 vW; uniform sampler2D uMacro; ${FOG_GLSL}
        void main() { float r = length(vQ), a = vK > 1.5 ? step(abs(vQ.x) + abs(vQ.y) * 0.7, 0.8) : smoothstep(1.0, ${hot ? '0.0' : '0.1'}, r);
          if (vK < 0.5) a *= smoothstep(0.25, 0.75, texture2D(uMacro, vQ * 0.16 + vC.xy * 3.0 + vW.xz * 0.01).g + (1.0 - r) * 0.35);
          if (a * vC.a < 0.004) discard; gl_FragColor = ${hot ? 'vec4(vC.rgb * a * vC.a * 3.0, 1.0)' : 'vec4(districtFog(vC.rgb, vW), a * vC.a)'}; }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 8;
  }
  fill(bits: Bit[], g: GameSim, eye: Vector3): void {
    const [r, gg, b] = g.light ? g.light.sample(eye) : [0.4, 0.4, 0.4];
    bits.forEach((q, i) => {
      const k = clamp01(q.life / q.total), l = q.kind === 1 ? [1, 1, 1] : [r * 1.3 + 0.12, gg * 1.3 + 0.1, b * 1.3 + 0.09];
      this.a.setXYZW(i, q.p.x, q.p.y, q.p.z, q.size); this.b.setXYZW(i, q.color.r * l[0], q.color.g * l[1], q.color.b * l[2], q.alpha * (q.kind === 0 ? k : Math.min(1, k * 4))); this.c.setXY(i, q.spin + (q.kind === 2 ? q.life * 12 : 0), q.kind);
    });
    this.geo.instanceCount = bits.length; this.a.needsUpdate = this.b.needsUpdate = this.c.needsUpdate = true;
  }
}

function holeMaterial(shared: Shared): MeshStandardMaterial {
  const c = document.createElement('canvas'); c.width = 192; c.height = 64;
  const x = c.getContext('2d')!;
  const spot = (cx: number, r: number, a: string, b: string): void => { const g = x.createRadialGradient(cx, 32, 0, cx, 32, r); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(cx - 32, 0, 64, 64); };
  // Stone: pale crater with a dark centre. Metal: clean hole with a bright rim. Wood: splintered.
  spot(32, 29, 'rgba(178,170,156,.75)', 'rgba(178,170,156,0)'); for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 8 + ((i * 37) % 17); x.fillStyle = i % 2 ? 'rgba(60,56,50,.5)' : 'rgba(205,198,184,.55)'; x.fillRect(32 + Math.cos(a) * r, 32 + Math.sin(a) * r, 3, 3); } spot(32, 11, 'rgba(10,9,8,1)', 'rgba(20,18,16,0)');
  spot(96, 24, 'rgba(30,28,26,.8)', 'rgba(30,28,26,0)'); x.strokeStyle = 'rgba(190,190,186,.9)'; x.lineWidth = 3; x.beginPath(); x.arc(96, 32, 12, 0, 7); x.stroke(); x.fillStyle = '#050505'; x.beginPath(); x.arc(96, 32, 10.5, 0, 7); x.fill();
  for (let i = 0; i < 18; i++) { x.strokeStyle = i % 2 ? 'rgba(196,158,104,.8)' : 'rgba(60,40,22,.7)'; x.lineWidth = 1.6; x.beginPath(); const a = i * 0.9; x.moveTo(160 + Math.cos(a) * 7, 32 + Math.sin(a) * 7); x.lineTo(160 + Math.cos(a) * 12, 32 + Math.sin(a) * (14 + (i % 5) * 3)); x.stroke(); } spot(160, 10, 'rgba(12,8,5,1)', 'rgba(20,12,8,0)');
  const t = new CanvasTexture(c), m = lit(new MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -4 }), { light: 'object', shared });
  m.baked.value.setRGB(0.32, 0.31, 0.3);
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aKind;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vec2((uv.x + aKind.x) / 3.0, uv.y);'); };
  m.customProgramCacheKey = () => 'hole';
  return m;
}
