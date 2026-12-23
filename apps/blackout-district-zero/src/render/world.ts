import {
  BackSide, BoxGeometry, BufferAttribute, BufferGeometry, Color, DirectionalLight, Group, IcosahedronGeometry, InstancedMesh, type IUniform, Matrix4, Mesh, MeshStandardMaterial,
  Object3D, PMREMGenerator, PlaneGeometry, Quaternion, Scene, ShaderMaterial, type Texture, Vector2, Vector3, type WebGLRenderer, AdditiveBlending, CanvasTexture, ConeGeometry, DoubleSide, FrontSide, SRGBColorSpace,
} from 'three';
import { Rng } from '../core/rng.ts';
import type { MaterialId } from '../data/surfaces.ts';
import { layoutFaces } from '../levels/faces.ts';
import type { LevelDef } from '../levels/types.ts';
import type { GameSim } from '../sim/game.ts';
import type { BakedLight } from './bakedLight.ts';
import { Kit } from './kit.ts';
import { FOG_GLSL, type Shared, finish, lit, sharedUniforms } from './materials.ts';
import { buildProps } from './props.ts';
import { type Surface, buildSurfaces, macroNoise } from './textures.ts';

/** Textures are the same in every level, so they are made once. */
let library: { macro: Texture; surfaces: Record<MaterialId, Surface> } | null = null;

/** The static world: buildings, props, sky, sun, doors and glass. */
export class WorldView {
  readonly scene = new Scene();
  readonly sun: DirectionalLight;
  readonly shared: Shared;
  readonly environment: Texture;
  private doors: Object3D[] = [];
  private panes = new Map<string, Mesh>();
  private sky: ShaderMaterial;
  private sunBack: Vector3;

  constructor(renderer: WebGLRenderer, level: LevelDef, baked: BakedLight, textureSize: number) {
    const { macro, surfaces } = (library ??= { macro: macroNoise(), surfaces: buildSurfaces(textureSize, Math.min(8, renderer.capabilities.getMaxAnisotropy())) });
    this.shared = sharedUniforms(level, macro, baked.range);

    this.sky = skyMaterial(level, macro);
    const dome = new Mesh(new IcosahedronGeometry(300, 4), this.sky);
    dome.frustumCulled = false; dome.renderOrder = -10;
    const skyScene = new Scene(); skyScene.add(dome);
    const pmrem = new PMREMGenerator(renderer);
    this.environment = pmrem.fromScene(skyScene, 0, 1, 1000).texture;
    pmrem.dispose();
    this.scene.environment = this.environment;
    this.scene.add(dome);

    this.addBoxes(level, surfaces, baked);
    this.addProps(level, baked);
    if (!level.safe) this.addBackdrop(level);
    this.addGlass(level);
    this.addDoors(level, baked);
    this.addSigns(level);
    this.addBeams(level);

    const s = level.sun;
    this.sun = new DirectionalLight(new Color(...s.color), s.power);
    this.sunBack = new Vector3(-s.dir.x, -s.dir.y, -s.dir.z);
    this.sun.castShadow = s.power > 0; this.sun.visible = s.power > 0;
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -34; cam.right = cam.top = 34; cam.near = 1; cam.far = 130;
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.035;
    this.scene.add(this.sun, this.sun.target);
  }

  setShadowSize(size: number): void {
    this.sun.shadow.mapSize.set(size, size);
    this.sun.shadow.map?.dispose(); this.sun.shadow.map = null as never;
  }

  private addBoxes(level: LevelDef, surfaces: Record<MaterialId, Surface>, baked: BakedLight): void {
    const layout = layoutFaces(level.boxes), groups = new Map<MaterialId, { pos: number[]; nor: number[]; tan: number[]; uv: number[]; uv1: number[]; idx: number[] }>();
    for (const f of layout.faces) {
      const b = level.boxes[f.box];
      let g = groups.get(b.mat);
      if (!g) groups.set(b.mat, (g = { pos: [], nor: [], tan: [], uv: [], uv1: [], idx: [] }));
      const base = g.pos.length / 3, m = surfaces[b.mat].metres;
      for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const x = f.c.x + f.u.x * f.hu * a + f.v.x * f.hv * c, y = f.c.y + f.u.y * f.hu * a + f.v.y * f.hv * c, z = f.c.z + f.u.z * f.hu * a + f.v.z * f.hv * c;
        g.pos.push(x, y, z); g.nor.push(f.n.x, f.n.y, f.n.z); g.tan.push(f.u.x, f.u.y, f.u.z, 1);
        // World-aligned, so neighbouring boxes continue the same pattern.
        g.uv.push((x * f.u.x + y * f.u.y + z * f.u.z) / m, (x * f.v.x + y * f.v.y + z * f.v.z) / m);
        g.uv1.push((f.rx + (a * 0.5 + 0.5) * f.rw) / layout.width, (f.ry + (c * 0.5 + 0.5) * f.rh) / layout.height);
      }
      g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    for (const [id, g] of groups) {
      const geo = new BufferGeometry(), S = surfaces[id];
      geo.setAttribute('position', new BufferAttribute(new Float32Array(g.pos), 3)); geo.setAttribute('normal', new BufferAttribute(new Float32Array(g.nor), 3)); geo.setAttribute('tangent', new BufferAttribute(new Float32Array(g.tan), 4));
      geo.setAttribute('uv', new BufferAttribute(new Float32Array(g.uv), 2)); geo.setAttribute('uv1', new BufferAttribute(new Float32Array(g.uv1), 2)); geo.setIndex(g.idx);
      const mat = lit(new MeshStandardMaterial({ map: S.map, normalMap: S.normal, normalScale: new Vector2(1, 1), lightMap: baked.lightmap, roughness: 1, metalness: S.metal, shadowSide: FrontSide }), { light: 'map', shared: this.shared, macro: true, puddles: id === 'asphalt' });
      const mesh = new Mesh(geo, mat);
      mesh.castShadow = id !== 'asphalt'; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
      this.scene.add(mesh);
    }
  }

  private addProps(level: LevelDef, baked: BakedLight): void {
    for (const [kind, geo] of buildProps(level.props)) {
      const light = baked.props.find((p) => p.finish === kind);
      const n = geo.attributes.position.count;
      // Out-of-date light data falls back to an even grey instead of failing.
      geo.setAttribute('aBaked', new BufferAttribute(light && light.count === n ? new Uint8Array(light.data) : new Uint8Array(n * 3).fill(70), 3, true));
      const mesh = new Mesh(geo, finish(kind, 'vertex', this.shared));
      mesh.castShadow = kind !== 'glow'; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
      this.scene.add(mesh);
    }
  }

  /** Silhouettes of the evacuated district beyond the walls. */
  private addBackdrop(level: LevelDef): void {
    const r = new Rng(42), n = 74, geo = new BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0);
    const mat = new ShaderMaterial({
      uniforms: { ...this.shared }, vertexShader: /* glsl */ `varying vec3 vWorld; varying vec3 vN; flat varying float vId;
        void main() { vec4 w = instanceMatrix * vec4(position, 1.0); vWorld = w.xyz; vN = normalize(mat3(instanceMatrix) * normal); vId = instanceMatrix[3].x * 3.1 + instanceMatrix[3].z; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `varying vec3 vWorld; varying vec3 vN; flat varying float vId; ${FOG_GLSL}
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          float u = abs(vN.x) > 0.5 ? vWorld.z : vWorld.x; vec2 g = vec2(u / 1.9, vWorld.y / 3.1), c = floor(g), q = fract(g);
          float win = step(0.27, q.x) * step(q.x, 0.73) * step(0.34, q.y) * step(q.y, 0.8) * step(0.12, hash(c * 1.7 + vId)) * step(abs(vN.y), 0.5) * step(4.0, vWorld.y);
          // Far away the windows blend into the wall instead of shimmering.
          win = mix(win, 0.22 * step(4.0, vWorld.y), smoothstep(0.16, 0.42, max(fwidth(g.x), fwidth(g.y))));
          float sunny = max(0.0, -dot(vN, uSunDir));
          float band = step(q.y, 0.12) * 0.25; vec3 base = mix(vec3(0.075, 0.075, 0.08), vec3(0.14, 0.1, 0.08), hash(vec2(vId, 1.0))) * (0.75 - band + sunny * vec3(2.0, 1.2, 0.7));
          vec3 glass = vec3(0.02, 0.024, 0.032) + pow(sunny, 2.0) * uFogSun * step(0.82, hash(c + vId)) * 1.8;
          gl_FragColor = vec4(districtFog(mix(base, glass, win), vWorld), 1.0);
        }`,
    });
    const mesh = new InstancedMesh(geo, mat, n), m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r.range(-0.04, 0.04), d = r.range(1.25, 2.6), x = Math.cos(a) * (level.bounds.maxX + 6) * d, z = Math.sin(a) * (level.bounds.maxZ + 8) * d;
      // Leave a gap where the sun stands so its light reaches the yard.
      const toSun = Math.atan2(-level.sun.dir.z, -level.sun.dir.x), gap = Math.abs(Math.atan2(Math.sin(a - toSun), Math.cos(a - toSun))) < 0.42;
      m.compose(new Vector3(x, -1, z), q.setFromAxisAngle(up, r.pick([0, 0, 0.12, -0.2])), new Vector3(r.range(11, 24), gap ? r.range(5, 9) : r.range(11, 21) * (0.7 + d * 0.38), r.range(11, 22)));
      mesh.setMatrixAt(i, m);
    }
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    const ground = new Mesh(new PlaneGeometry(700, 700).rotateX(-Math.PI / 2), new ShaderMaterial({ uniforms: { ...this.shared }, vertexShader: 'varying vec3 vWorld; void main() { vWorld = position + vec3(0.0, -0.06, 0.0); gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0); }', fragmentShader: `varying vec3 vWorld; ${FOG_GLSL} void main() { gl_FragColor = vec4(districtFog(vec3(0.05, 0.048, 0.045), vWorld), 1.0); }` }));
    ground.frustumCulled = false;
    this.scene.add(ground);
  }

  private addGlass(level: LevelDef): void {
    const mat = new MeshStandardMaterial({ color: 0x8fa3a6, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.2, envMapIntensity: 1.1, side: DoubleSide, depthWrite: false, forceSinglePass: true });
    for (const p of level.panes) {
      const m = new Mesh(new PlaneGeometry(p.hx * 2, p.hy * 2), mat);
      m.position.set(p.x, p.y, p.z); m.rotation.y = p.yaw; m.renderOrder = 5;
      this.panes.set(p.id, m); this.scene.add(m);
    }
  }

  private addDoors(level: LevelDef, baked: BakedLight): void {
    for (const d of level.doors) {
      const k = new Kit(), w = d.width, h = d.height, steel = d.mat === 'steel', c = steel ? 0x4d5a5c : 0x6e5236;
      k.box(steel ? 'paint' : 'matte', c, [w / 2, h / 2, 0], [w, h, 0.045]);
      for (const z of [-0.03, 0.03]) {
        if (steel) { k.box('paint', 0x566466, [w / 2, h * 0.72, z], [w * 0.72, h * 0.36, 0.012]); k.box('paint', 0x566466, [w / 2, h * 0.27, z], [w * 0.72, h * 0.36, 0.012]); }
        else for (const [y, s] of [[0.74, 0.38], [0.27, 0.4]]) k.box('matte', 0x7b5d3e, [w / 2, h * y, z], [w * 0.7, h * s, 0.012]);
        k.box('metal', 0xa6a8a4, [w - 0.09, h * 0.47, z * 1.9], [0.12, 0.022, 0.022]); k.box('metal', 0x8b8d8a, [w - 0.06, h * 0.47, z * 1.25], [0.05, 0.18, 0.01]);
      }
      const g = new Group(), [r, gg, b] = baked.field.sample({ x: d.hinge.x, y: d.hinge.y + 1, z: d.hinge.z });
      for (const [kind, geo] of k.build()) { const m = finish(kind, 'object', this.shared); m.baked.value.setRGB(r, gg, b); const mesh = new Mesh(geo, m); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh); }
      g.position.set(d.hinge.x, d.hinge.y, d.hinge.z);
      this.doors.push(g); this.scene.add(g);
    }
  }

  private addSigns(level: LevelDef): void {
    for (const p of level.props) {
      if (p.kind !== 'sign' || !p.text) continue;
      const w = Math.max(2.2, p.text.length * 0.17), c = document.createElement('canvas');
      c.width = 1024; c.height = Math.round((1024 * 0.48) / w);
      const x = c.getContext('2d')!;
      x.fillStyle = '#22303a'; x.fillRect(0, 0, c.width, c.height);
      x.fillStyle = '#cfc9b6'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `600 ${Math.round(c.height * 0.56)}px "Bahnschrift", "Arial Narrow", sans-serif`;
      x.fillText(p.text, c.width / 2, c.height * 0.54, c.width * 0.92);
      const r = new Rng(p.seed);
      x.globalCompositeOperation = 'multiply';
      for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(90,70,50,${r.next() * 0.16})`; x.fillRect(r.next() * c.width, r.next() * c.height, r.range(2, 70), r.range(1, 10)); }
      const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
      const m = lit(new MeshStandardMaterial({ map: t, roughness: 0.7 }), { light: 'object', shared: this.shared });
      m.baked.value.setRGB(0.5, 0.48, 0.45);
      const mesh = new Mesh(new PlaneGeometry(w, 0.48), m), f = 0.012;
      mesh.position.set(p.x - Math.sin(p.yaw) * f * 0, p.y, p.z);
      // The board's face looks along the prop's back, towards whoever reads it.
      mesh.rotation.y = p.yaw; mesh.position.x += Math.sin(p.yaw) * 0.052; mesh.position.z += Math.cos(p.yaw) * 0.052;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
  }

  /** Soft light shafts under lit lamps, suggesting dust in the air. */
  private addBeams(level: LevelDef): void {
    const mat = (c: number): ShaderMaterial => new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, uniforms: { uC: { value: new Color(c) } },
      vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main() { vUv = uv; vec4 m = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-m.xyz); gl_Position = projectionMatrix * m; }',
      fragmentShader: 'uniform vec3 uC; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main() { float e = pow(abs(dot(normalize(vN), vV)), 2.2); gl_FragColor = vec4(uC * e * pow(clamp(vUv.y, 0.0, 1.0), 1.7) * 0.16, 1.0); }',
    });
    const warm = mat(0xffa95a);
    for (const p of level.props) if (p.kind === 'lamp' && p.size) {
      const m = new Mesh(new ConeGeometry(2.6, 4.8, 28, 1, true), warm);
      m.position.set(p.x - Math.sin(p.yaw) * 1.15, p.y + 2.42, p.z - Math.cos(p.yaw) * 1.15); m.renderOrder = 6;
      this.scene.add(m);
    }
  }

  breakPane(id: string): Mesh | null { const m = this.panes.get(id); if (!m) return null; m.visible = false; return m; }

  update(g: GameSim, eye: Vector3, time: number): void {
    this.sky.uniforms.uTime.value = time;
    g.doors.forEach((d, i) => { this.doors[i].rotation.y = d.def.yaw + d.swing * d.def.swing; });
    for (const p of g.panes) { const m = this.panes.get(p.id); if (m) m.visible = !p.broken; }
    // Snap the shadow area to whole texels so edges do not crawl while moving.
    const size = (this.sun.shadow.camera.right * 2) / this.sun.shadow.mapSize.x, snap = (v: number): number => Math.round(v / (size * 8)) * size * 8;
    this.sun.target.position.set(snap(eye.x), 0, snap(eye.z));
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunBack, 70);
  }
}

function skyMaterial(level: LevelDef, macro: Texture): ShaderMaterial {
  const s = level.sky, u: Record<string, IUniform> = {
    uSunDir: { value: new Vector3(level.sun.dir.x, level.sun.dir.y, level.sun.dir.z) }, uSun: { value: new Color(...level.sun.color) }, uZenith: { value: new Color(...s.zenith) }, uHorizon: { value: new Color(...s.horizon) },
    uFogTint: { value: new Color(...level.fog.color) }, uPower: { value: s.power }, uMacro: { value: macro }, uTime: { value: 0 },
  };
  return new ShaderMaterial({
    uniforms: u, side: BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: /* glsl */ `varying vec3 vDir; uniform vec3 uSunDir, uSun, uZenith, uHorizon, uFogTint; uniform float uPower, uTime; uniform sampler2D uMacro;
      void main() {
        vec3 d = normalize(vDir); float up = max(d.y, 0.0), s = max(0.0, -dot(d, uSunDir));
        vec3 c = mix(uHorizon, uZenith, pow(up, 0.55)) + uSun * (pow(s, 6.0) * 0.9 * (1.0 - pow(up, 0.55) * 0.5) + pow(s, 900.0) * 14.0);
        vec2 q = d.xz / (up + 0.16);
        float n = texture2D(uMacro, q * 0.055 + uTime * 0.0004).r * 0.62 + texture2D(uMacro, q * 0.16 - uTime * 0.0007).g * 0.38;
        float cloud = smoothstep(0.42, 0.6, n) * smoothstep(0.0, 0.16, up);
        vec3 under = mix(uHorizon * 0.42, uSun * 1.25, pow(s, 2.2) * 0.8 + 0.04) * (1.25 - smoothstep(0.5, 0.74, n) * 0.75);
        c = mix(c, under, cloud * 0.88);
        c = mix(uFogTint + uSun * pow(s, 5.0) * 0.5, c, smoothstep(-0.02, 0.2, d.y));
        gl_FragColor = vec4(c * uPower, 1.0);
      }`,
  });
}

