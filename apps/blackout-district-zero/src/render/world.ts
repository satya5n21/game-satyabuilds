import {
  BackSide, Box3, BoxGeometry, BufferAttribute, BufferGeometry, Color, DirectionalLight, Group, IcosahedronGeometry, InstancedMesh, type IUniform, type Material, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Sphere, SpotLight, type WebGLRenderTarget,
  Object3D, PMREMGenerator, PlaneGeometry, Quaternion, Scene, ShaderMaterial, type Texture, Vector2, Vector3, type WebGLRenderer, AdditiveBlending, CanvasTexture, ConeGeometry, DoubleSide, FrontSide, SRGBColorSpace,
} from 'three';
import { clamp01, dirFrom, rightOf } from '../core/math.ts';
import { Rng } from '../core/rng.ts';
import { CONDITIONS, type ConditionDef, SUNS, lightMix } from '../data/conditions.ts';
import type { MaterialId } from '../data/surfaces.ts';
import { layoutFaces } from '../levels/faces.ts';
import { LIFT } from '../levels/industrial.ts';
import type { LevelDef, PropDef } from '../levels/types.ts';
import type { GameSim } from '../sim/game.ts';
import type { BakedLight } from './bakedLight.ts';
import { Kit } from './kit.ts';
import { FOG_GLSL, type Shared, finish, lit, sharedUniforms } from './materials.ts';
import { PhotoProps, type Photos, loadPhotos } from './photo.ts';
import { buildProps, fillProp } from './props.ts';
import { type Surface, buildSurfaces, macroNoise } from './textures.ts';
import { Rain } from './weather.ts';

/** Textures are the same in every level, so they are made once. */
let library: { macro: Texture; surfaces: Record<MaterialId, Surface> } | null = null;
let photos: Photos | null = null;
/** Fetches photographed surfaces and scanned models. Must finish before the first world is built. */
export async function preparePhotos(renderer: WebGLRenderer): Promise<void> { photos ??= await loadPhotos(Math.min(8, renderer.capabilities.getMaxAnisotropy())); }
/** Zones that use the scanned models so far. */
const SCANNED = new Set(['downtown']);

interface Zone { part: LevelDef; group: Group; deep: boolean }
/** Places where the surface and the facility below can see each other: the metro stairs and the lift shaft. */
const MOUTHS = [{ x: 48, z: 16, r: 15 }, { x: LIFT.x, z: LIFT.z, r: 11 }];
const DARK = { color: new Color(0.014, 0.016, 0.02), density: 0.012 };

/** Weather for places that have none of their own: whatever the level itself says. */
function ownCondition(l: LevelDef): ConditionDef {
  return { ...CONDITIONS.dusk, sun: l.sun.power > 0 ? 'a' : null, direct: { color: l.sun.color, power: l.sun.power, bounce: 1 }, sky: { ...CONDITIONS.dusk.sky, zenith: l.sky.zenith, horizon: l.sky.horizon, power: l.sky.power }, fog: l.fog };
}

/** The world on screen: buildings, props, sky, sun, weather, doors, glass and machines. The district is added zone by zone. */
export class WorldView {
  readonly scene = new Scene();
  readonly sun: DirectionalLight;
  readonly shared: Shared;
  environment!: Texture;
  condition!: ConditionDef;
  private level: LevelDef; private renderer: WebGLRenderer; private surfaces: Record<MaterialId, Surface>;
  private zones: Zone[] = []; private group!: Group;
  private doors = new Map<string, { root: Object3D; paint: ReturnType<typeof lit>[]; at: Vector3; field: BakedLight['field'] }>();
  private panes = new Map<string, Mesh>(); private signs: { m: ReturnType<typeof lit>; at: Vector3; field: BakedLight['field'] }[] = [];
  private sky: ShaderMaterial; private skyScene = new Scene(); private env: WebGLRenderTarget | null = null; private outside = new Group();
  private sunDir = new Vector3(0, -1, 0); private torch = new SpotLight(0xfff1d6, 0, 34, 0.42, 0.55, 1.15); private rain: Rain;
  private live = new Group(); private lamps: { id: string; mat: MeshStandardMaterial }[] = []; private lifts: { platform: Group; low: Group; high: Group }[] = []; private liveMats: { m: ReturnType<typeof lit>; at: Vector3 }[] = [];
  private propMats = new Map<string, ReturnType<typeof finish>>(); private scans: PhotoProps[] = []; private chunks: { mesh: Mesh; centre: Vector3; radius: number }[] = [];
  /** 0 in the open to 1 underground. */
  deep = 0;

  constructor(renderer: WebGLRenderer, level: LevelDef, textureSize: number) {
    const { macro, surfaces } = (library ??= { macro: macroNoise(), surfaces: buildSurfaces(textureSize, Math.min(8, renderer.capabilities.getMaxAnisotropy()), photos?.surfaces) });
    this.level = level; this.renderer = renderer; this.surfaces = surfaces; this.shared = sharedUniforms(level, macro, 6);
    this.sky = skyMaterial(macro);
    const dome = new Mesh(new IcosahedronGeometry(300, 4), this.sky); dome.frustumCulled = false; dome.renderOrder = -10; this.scene.add(dome);
    const twin = new Mesh(dome.geometry, this.sky); twin.frustumCulled = false; this.skyScene.add(twin);

    this.sun = new DirectionalLight(0xffffff, 1); this.sun.castShadow = this.sun.visible = level.sun.power > 0;
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -34; cam.right = cam.top = 34; cam.near = 1; cam.far = 130;
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.035;
    this.scene.add(this.sun, this.sun.target, this.torch, this.torch.target, this.live, this.outside);
    if (!level.safe) this.addBackdrop(level);
    if (level.lifts) this.addUnderlay(level);
    this.rain = new Rain(this.scene, level, this.shared);
    this.setCondition(ownCondition(level));
  }

  /** Adds the walls and things of one zone. */
  addZone(part: LevelDef, baked: BakedLight): void {
    this.group = new Group(); this.zones.push({ part, group: this.group, deep: part.floor !== undefined }); this.scene.add(this.group);
    this.addBoxes(part, this.surfaces, baked); this.addProps(part, baked); this.addGlass(part); this.addDoors(part, baked); this.addSigns(part, baked); this.addBeams(part);
  }
  has(id: string): boolean { return this.zones.some((z) => z.part.id === id); }

  /** Sets weather and time of day. Meant for the moments behind a cover: the reflections are drawn anew. */
  setCondition(c: ConditionDef | null): void {
    const k = c ?? ownCondition(this.level), u = this.sky.uniforms, s = this.shared, power = k.sun ? k.direct.power : 0, glow = Math.min(1, power / 2.7);
    this.condition = k;
    const d = k.sun ? (c ? SUNS[k.sun] : this.level.sun.dir) : { x: 0, y: -1, z: 0 }; this.sunDir.set(d.x, d.y, d.z);
    this.sun.color.setRGB(...k.direct.color); s.uSunDir.value.copy(this.sunDir); s.uFogSun.value.setRGB(...k.direct.color).multiplyScalar(0.95 * glow);
    const m = lightMix(k); s.uSkyTint.value.setRGB(...m.sky); s.uSunA.value.setRGB(...m.a); s.uSunB.value.setRGB(...m.b); s.uFar.value = k.backdrop; s.uWet.value = k.rain; this.rain.set(k.rain);
    u.uSunDir.value.copy(this.sunDir); u.uSun.value.setRGB(...k.direct.color).multiplyScalar(glow); u.uZenith.value.setRGB(...k.sky.zenith); u.uHorizon.value.setRGB(...k.sky.horizon); u.uFogTint.value.setRGB(...k.fog.color); u.uPower.value = k.sky.power; u.uClouds.value = k.sky.clouds;
    const pm = new PMREMGenerator(this.renderer), old = this.env; this.env = pm.fromScene(this.skyScene, 0, 1, 1000); pm.dispose(); old?.dispose();
    this.environment = this.scene.environment = this.env.texture;
  }
  /** Things that take one light value for the whole object follow the mixed light. */
  relight(): void {
    for (const s of this.scans) s.relight();
    for (const d of this.doors.values()) { const [r, g, b] = d.field.sample(d.at); for (const m of d.paint) m.baked.value.setRGB(r, g, b); }
    for (const q of this.signs) { const [r, g, b] = q.field.sample(q.at); q.m.baked.value.setRGB(r * 1.15 + 0.01, g * 1.15 + 0.01, b * 1.15 + 0.01); }
  }

  setShadowSize(size: number): void {
    this.sun.shadow.mapSize.set(size, size);
    this.sun.shadow.map?.dispose(); this.sun.shadow.map = null as never;
  }

  /** Splits one geometry into tiles that share its vertices, so only what is near and in view is drawn. */
  private tiles(geo: BufferGeometry, mat: Material, cell: number, shadow: boolean): void {
    const P = geo.attributes.position, n = geo.index ? geo.index.count : P.count, at = (i: number): number => (geo.index ? geo.index.getX(i) : i), cells = new Map<string, number[]>();
    for (let i = 0; i < n; i += 3) { const a = at(i), key = `${Math.floor(P.getX(a) / cell)},${Math.floor(P.getZ(a) / cell)}`; let l = cells.get(key); if (!l) cells.set(key, (l = [])); l.push(a, at(i + 1), at(i + 2)); }
    for (const idx of cells.values()) {
      const g = new BufferGeometry(); for (const k of Object.keys(geo.attributes)) g.setAttribute(k, geo.attributes[k]);
      g.setIndex(new BufferAttribute(new Uint32Array(idx), 1)); const box = new Box3(), v = new Vector3(); for (const a of idx) box.expandByPoint(v.fromBufferAttribute(P, a)); g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new Sphere());
      const m = new Mesh(g, mat); m.castShadow = shadow; m.receiveShadow = true; m.matrixAutoUpdate = false; this.group.add(m); this.chunks.push({ mesh: m, centre: g.boundingSphere.center, radius: g.boundingSphere.radius });
    }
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
      const mat = lit(new MeshStandardMaterial({ map: S.map, normalMap: S.normal, normalScale: new Vector2(1, 1), lightMap: baked.lamps, roughness: 1, metalness: S.metal, shadowSide: FrontSide }), { light: 'map', shared: this.shared, sky: baked.sky, macro: true, puddles: id === 'asphalt' });
      this.tiles(geo, mat, 50, id !== 'asphalt' && id !== 'grass' && id !== 'gravel');
    }
  }

  private addProps(level: LevelDef, baked: BakedLight): void {
    const scan = photos && SCANNED.has(level.id) ? new PhotoProps(level, photos, this.shared, baked.field) : null, gone = new Map<string, [number, number][]>();
    if (scan) { this.scans.push(scan); scan.relight(); for (const m of scan.meshes) { this.group.add(m.mesh); this.chunks.push(m); } }
    // The simple models are still built, because the baked light counts their points; replaced ones are left out of the drawing.
    for (const [kind, geo] of buildProps(level.props, (p, from, to) => { if (scan?.replaced.has(p)) for (const [f, n] of to) { const a = from.get(f) ?? 0; if (n > a) { const l = gone.get(f); if (l) l.push([a, n]); else gone.set(f, [[a, n]]); } } })) {
      const light = baked.props.find((p) => p.finish === kind);
      const n = geo.attributes.position.count;
      // Out-of-date light data falls back to an even grey instead of failing.
      const ok = light && light.count === n;
      geo.setAttribute('aBaked', new BufferAttribute(ok ? light.lamps : new Uint8Array(n * 4).fill(40), 4, true)); geo.setAttribute('aSky', new BufferAttribute(ok ? light.sky : new Uint8Array(n * 4).fill(60), 4, true));
      let mat = this.propMats.get(kind); if (!mat) this.propMats.set(kind, (mat = finish(kind, 'vertex', this.shared)));
      const cut = gone.get(kind); if (cut) { const idx: number[] = []; let at = 0; for (const [a, b] of [...cut, [n, n]]) { while (at < a) idx.push(at++); at = b; } geo.setIndex(new BufferAttribute(new Uint32Array(idx), 1)); }
      this.tiles(geo, mat, 34, kind !== 'glow');
    }
  }

  /** Silhouettes of the evacuated district beyond the walls. */
  private addBackdrop(level: LevelDef): void {
    const r = new Rng(42), n = level.parts ? 120 : 74, geo = new BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0);
    const mat = new ShaderMaterial({
      uniforms: { ...this.shared }, vertexShader: /* glsl */ `varying vec3 vWorld; varying vec3 vN; flat varying float vId;
        void main() { vec4 w = instanceMatrix * vec4(position, 1.0); vWorld = w.xyz; vN = normalize(mat3(instanceMatrix) * normal); vId = instanceMatrix[3].x * 3.1 + instanceMatrix[3].z; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `varying vec3 vWorld; varying vec3 vN; flat varying float vId; uniform float uFar; ${FOG_GLSL}
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          float u = abs(vN.x) > 0.5 ? vWorld.z : vWorld.x; vec2 g = vec2(u / 1.9, vWorld.y / 3.1), c = floor(g), q = fract(g);
          float win = step(0.27, q.x) * step(q.x, 0.73) * step(0.34, q.y) * step(q.y, 0.8) * step(0.12, hash(c * 1.7 + vId)) * step(abs(vN.y), 0.5) * step(4.0, vWorld.y);
          // Far away the windows blend into the wall instead of shimmering.
          win = mix(win, 0.22 * step(4.0, vWorld.y), smoothstep(0.16, 0.42, max(fwidth(g.x), fwidth(g.y))));
          float sunny = max(0.0, -dot(vN, uSunDir));
          float day = min(1.0, dot(uFogSun, vec3(0.5))); sunny *= day; float band = step(q.y, 0.12) * 0.25; vec3 base = mix(vec3(0.075, 0.075, 0.08), vec3(0.14, 0.1, 0.08), hash(vec2(vId, 1.0))) * (0.75 - band + sunny * vec3(2.0, 1.2, 0.7));
          vec3 glass = vec3(0.02, 0.024, 0.032) + pow(sunny, 2.0) * uFogSun * step(0.82, hash(c + vId)) * 1.8;
          gl_FragColor = vec4(districtFog(mix(base, glass, win) * uFar, vWorld), 1.0);
        }`,
    });
    const B = level.bounds, w = B.maxX - B.minX, h = B.maxZ - B.minZ, wild = B.minX < -100, m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), towers: Matrix4[] = [], trees: Matrix4[] = [];
    // Walks once around the map. Woods stand behind the forest and buildings behind the rest.
    const spot = (t: number, out: number): Vector3 => {
      let s = t * 2 * (w + h); const side = s < w ? 0 : s < w + h ? 1 : s < 2 * w + h ? 2 : 3; s -= [0, w, w + h, 2 * w + h][side];
      return side === 0 ? new Vector3(B.minX + s, 0, B.minZ - out) : side === 1 ? new Vector3(B.maxX + out, 0, B.minZ + s) : side === 2 ? new Vector3(B.maxX - s, 0, B.maxZ + out) : new Vector3(B.minX - out, 0, B.maxZ - s);
    };
    const cx = (B.minX + B.maxX) / 2, cz = (B.minZ + B.maxZ) / 2, suns = [level.sun.dir, ...(level.sun2 ? [level.sun2] : [])].map((d) => Math.atan2(-d.z, -d.x));
    for (let i = 0; i < n; i++) {
      const out = r.range(13, 78), v = spot((i + r.range(-0.4, 0.4) + n) / n % 1, out); if (wild && v.x < -62) continue;
      // Leave a gap where the sun stands so its light has a way in.
      const a = Math.atan2(v.z - cz, v.x - cx), gap = suns.some((t) => Math.abs(Math.atan2(Math.sin(a - t), Math.cos(a - t))) < 0.42);
      towers.push(m.compose(v.setY(-1), q.setFromAxisAngle(up, r.pick([0, 0, 0.12, -0.2])), new Vector3(r.range(11, 24), gap ? r.range(5, 9) : r.range(12, 23) * (0.95 + out * 0.012), r.range(11, 22))).clone());
    }
    if (wild) for (let i = 0; i < 620; i++) { const v = spot(r.next(), r.range(4, 60)); if (v.x > -54) continue; const hi = r.range(8, 17); trees.push(m.compose(v.setY(-0.5), q.setFromAxisAngle(up, r.range(0, 6)), new Vector3(hi * 0.2, hi, hi * 0.2)).clone()); }
    const add = (g: BufferGeometry, mt: ShaderMaterial, list: Matrix4[]): void => { if (!list.length) return; const mesh = new InstancedMesh(g, mt, list.length); list.forEach((x, i) => mesh.setMatrixAt(i, x)); mesh.frustumCulled = false; this.outside.add(mesh); };
    add(geo, mat, towers);
    add(new ConeGeometry(1, 1, 7, 3).translate(0, 0.5, 0), new ShaderMaterial({
      uniforms: { ...this.shared }, vertexShader: 'varying vec3 vWorld; varying vec3 vN; varying float vT; void main() { vec4 w = instanceMatrix * vec4(position * vec3(1.0 + 0.35 * sin(position.y * 40.0), 1.0, 1.0), 1.0); vWorld = w.xyz; vT = position.y; vN = normalize(mat3(instanceMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 vWorld; varying vec3 vN; varying float vT; uniform float uFar; ${FOG_GLSL} void main() { float sunny = max(0.0, -dot(normalize(vN), uSunDir)); gl_FragColor = vec4(districtFog((vec3(0.018, 0.026, 0.018) * (0.5 + vT) + sunny * uFogSun * vec3(0.05, 0.07, 0.035)) * uFar, vWorld), 1.0); }`,
    }), trees);
    // Plain ground around the map, with a hole where the map is.
    const far = 420, y = -0.06, quads = [[-far, far, -far, B.minZ], [-far, far, B.maxZ, far], [-far, B.minX, B.minZ, B.maxZ], [B.maxX, far, B.minZ, B.maxZ]], pos = quads.flatMap(([a, b, c, d]) => [a, y, c, a, y, d, b, y, d, a, y, c, b, y, d, b, y, c]);
    const ground = new BufferGeometry(); ground.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    const plane = new Mesh(ground, new ShaderMaterial({ uniforms: { ...this.shared }, vertexShader: 'varying vec3 vWorld; void main() { vWorld = position; gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0); }', fragmentShader: `varying vec3 vWorld; uniform float uFar; ${FOG_GLSL} void main() { gl_FragColor = vec4(districtFog(vec3(0.05, 0.048, 0.045) * uFar, vWorld), 1.0); }` }));
    plane.frustumCulled = false; this.outside.add(plane);
  }

  /** Unseen ground that throws shadows, so the sun cannot shine through the street into the tunnels. */
  private addUnderlay(level: LevelDef): void {
    const B = level.bounds, holes = [[43.8, 52.2, 13, 21.5], [LIFT.x - 2.05, LIFT.x + 2.05, LIFT.z - 2.05, LIFT.z + 2.05]], xs = [B.minX - 4, ...holes.flatMap((h) => [h[0], h[1]]), B.maxX + 4].sort((a, b) => a - b), pos: number[] = [], y = -0.5;
    for (let i = 0; i + 1 < xs.length; i++) {
      const a = xs[i], b = xs[i + 1], cut = holes.find((h) => h[0] <= a && h[1] >= b), rows = cut ? [[B.minZ - 4, cut[2]], [cut[3], B.maxZ + 4]] : [[B.minZ - 4, B.maxZ + 4]];
      for (const [c, d] of rows) pos.push(a, y, c, a, y, d, b, y, d, a, y, c, b, y, d, b, y, c);
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3));
    const m = new Mesh(g, new MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: DoubleSide, shadowSide: DoubleSide })); m.castShadow = true; m.frustumCulled = false; this.scene.add(m);
  }

  private addGlass(level: LevelDef): void {
    const mat = new MeshStandardMaterial({ color: 0x8fa3a6, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.2, envMapIntensity: 1.1, side: DoubleSide, depthWrite: false, forceSinglePass: true });
    for (const p of level.panes) {
      const m = new Mesh(new PlaneGeometry(p.hx * 2, p.hy * 2), mat);
      m.position.set(p.x, p.y, p.z); m.rotation.y = p.yaw; m.renderOrder = 5;
      this.panes.set(p.id, m); this.group.add(m);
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
      const g = new Group(), paint: ReturnType<typeof lit>[] = [];
      for (const [kind, geo] of k.build()) { const m = finish(kind, 'object', this.shared); paint.push(m); const mesh = new Mesh(geo, m); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh); }
      g.position.set(d.hinge.x, d.hinge.y, d.hinge.z);
      this.doors.set(d.id, { root: g, paint, at: new Vector3(d.hinge.x, d.hinge.y + 1, d.hinge.z), field: baked.field }); this.group.add(g);
    }
  }

  private addSigns(level: LevelDef, baked: BakedLight): void {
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
      const mesh = new Mesh(new PlaneGeometry(w, 0.48), m), f = 0.012;
      mesh.position.set(p.x - Math.sin(p.yaw) * f * 0, p.y, p.z);
      // The board's face looks along the prop's back, towards whoever reads it.
      mesh.rotation.y = p.yaw; mesh.position.x += Math.sin(p.yaw) * 0.052; mesh.position.z += Math.cos(p.yaw) * 0.052;
      mesh.receiveShadow = true; this.signs.push({ m, field: baked.field, at: new Vector3(p.x + Math.sin(p.yaw) * 0.6, p.y, p.z + Math.cos(p.yaw) * 0.6) });
      this.group.add(mesh);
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
      this.group.add(m);
    }
  }

  breakPane(id: string): Mesh | null { const m = this.panes.get(id); if (!m) return null; m.visible = false; return m; }

  /** Builds what a new game brings along: gates, lift, switches and papers. */
  stage(g: GameSim): void {
    this.live.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); (o.material as Material).dispose(); } }); this.live.clear(); this.lamps = []; this.lifts = []; this.liveMats = [];
    const build = (k: Kit, x: number, y: number, z: number, yaw: number, lamp?: string): Group => {
      const root = new Group();
      for (const [kind, geo] of k.build()) { const m = finish(kind, 'object', this.shared), mesh = new Mesh(geo, m); mesh.castShadow = kind !== 'glow'; mesh.receiveShadow = true; root.add(mesh); if (kind === 'glow' && lamp) this.lamps.push({ id: lamp, mat: m }); else this.liveMats.push({ m, at: new Vector3(x, y + 0.4, z) }); }
      root.position.set(x, y, z); root.rotation.y = yaw; this.live.add(root); return root;
    };
    for (const q of g.gates) {
      const k = new Kit(), { hx, hy, hz } = q.def, wide = hz > hx, half = wide ? hz : hx, thick = wide ? hx : hz; k.push(0, 0, 0, wide ? Math.PI / 2 : 0);
      k.box('paint', 0x46524f, [0, 0, 0], [half * 2, hy * 2, thick]); for (let x = -half + 0.25; x < half; x += 0.5) k.box('paint', 0x505d59, [x, 0, 0], [0.12, hy * 2, thick * 2]);
      for (const y of [-hy + 0.09, hy - 0.09]) k.box('metal', 0x6c7272, [0, y, 0], [half * 2, 0.18, thick * 2.2]); if (hy > 1.5) for (let x = -half + 0.4; x < half; x += 0.8) k.box('paint', 0xb5912e, [x, -hy * 0.15, 0], [0.4, 0.3, thick * 2.1]); k.pop();
      const root = build(k, q.box.x, q.box.y, q.box.z, q.def.yaw);
      // A raised shutter is rolled up under the lintel.
      if (q.open && q.def.open.y > 1) { root.scale.y = 0.05; root.position.y = q.def.y + q.def.hy * 0.95; }
    }
    for (const l of g.lifts) {
      const { hx, hz } = l.def, k = new Kit(); k.box('metal', 0x585e5e, [0, -0.07, 0], [hx * 2 + 0.2, 0.14, hz * 2 + 0.2]); for (const s of [-1, 1]) { k.box('paint', 0xb5912e, [s * (hx - 0.05), 0.003, 0], [0.12, 0.012, hz * 2]); k.box('metal', 0x7d8283, [s * (hx - 0.02), 1.05, 0], [0.05, 0.05, hz * 2]); for (const z of [-1, 0, 1]) k.box('metal', 0x7d8283, [s * (hx - 0.02), 0.5, z * (hz - 0.05)], [0.05, 1.1, 0.05]); }
      const ride = l.def.buttons.find((b) => b.on === 'ride')!.pos; k.push(ride.x - l.def.x, ride.y, ride.z - l.def.z, -Math.PI / 2); k.bevel('paint', 0x4c5559, [0, 0, 0], [0.24, 0.34, 0.09], 0.01); k.cyl('paint', 0xb3261c, [0, -0.07, -0.05], 0.03, 0.03, 12, [Math.PI / 2, 0, 0]); k.cyl('paint', 0x3f8f4a, [0, 0.05, -0.05], 0.03, 0.03, 12, [Math.PI / 2, 0, 0]); k.pop();
      const fence = (y: number): Group => { const f = new Kit(); for (let x = -hx; x <= hx + 0.01; x += hx / 7) f.box('metal', 0x8b7a35, [x, 0, 0], [0.03, 2.6, 0.03]); for (const v of [-1.28, 0, 1.28]) f.box('metal', 0x8b7a35, [0, v, 0], [hx * 2 + 0.2, 0.07, 0.045]); return build(f, l.def.x, y, l.def.z + hz + 0.1, 0); };
      this.lifts.push({ platform: build(k, l.def.x, l.y, l.def.z, 0), low: fence(l.def.low), high: fence(l.def.high) });
    }
    for (const m of g.machines) {
      const k = new Kit(), lamp = (x: number, y: number, z: number): void => { k.box('glow', 0xffffff, [x, y, z], [0.035, 0.035, 0.02]); };
      if (m.look === 'none') continue;
      if (m.look === 'panel') { lamp(0, 0.21, -0.075); build(k, m.pos.x, m.pos.y, m.pos.z, m.yaw, m.id); continue; }
      if (m.look === 'document') { k.box('matte', 0x9c8a62, [0, 0.004, 0], [0.24, 0.006, 0.32]); k.box('matte', 0xd9d4c4, [0.006, 0.009, 0.004], [0.21, 0.004, 0.295], [0, 0.05, 0]); k.box('matte', 0x8d2f26, [0.06, 0.0125, -0.1], [0.07, 0.002, 0.03], [0, 0.05, 0]); build(k, m.pos.x, m.pos.y, m.pos.z, m.yaw); continue; }
      const prop: PropDef = { kind: m.look, x: 0, y: 0, z: 0, yaw: 0, seed: 1 }; fillProp(k, prop); if (m.look === 'keypad') lamp(0.07, 0.17, -0.03); else if (m.look === 'lever') lamp(0.09, 0.15, -0.065); else lamp(0.1, 0.62, -0.2);
      build(k, m.pos.x, m.look === 'transmitter' ? m.pos.y - 0.8 : m.pos.y, m.pos.z, m.yaw, m.id);
    }
    for (const q of this.liveMats) { const [r, gg, b] = g.light ? g.light.sample(q.at) : [0.3, 0.3, 0.3]; q.m.baked.value.setRGB(r, gg, b); }
  }

  /** Draws a little of everything, so nothing compiles later. */
  showAll(on: boolean): void { this.rain.showAll(on, this.condition.rain); for (const z of this.zones) z.group.visible = true; for (const c of this.chunks) c.mesh.visible = true; this.warming = on; }
  private warming = false;

  update(g: GameSim, eye: Vector3, time: number): void {
    this.sky.uniforms.uTime.value = time;
    for (const d of g.doors) { const v = this.doors.get(d.def.id); if (v) v.root.rotation.y = d.def.yaw + d.swing * d.def.swing; }
    for (const p of g.panes) { const m = this.panes.get(p.id); if (m) m.visible = !p.broken; }
    g.lifts.forEach((l, i) => { const v = this.lifts[i]; if (!v) return; v.platform.position.y = l.y; v.low.position.y = l.def.low + 1.3 + l.gates.low * 2.5; v.high.position.y = l.def.high + 1.3 + l.gates.high * 2.5; });
    for (const l of this.lamps) { const m = g.machines.find((x) => x.id === l.id), c = m?.lamp ?? 'off', blink = c === 'red' ? 0.4 + 0.6 * Number(Math.sin(time * 9) > 0) : 1; const [R, G2, B2] = ({ off: [0.05, 0.05, 0.05], green: [0.1, 0.9, 0.25], amber: [1, 0.55, 0.08], red: [1, 0.08, 0.04] } as const)[c]; l.mat.color.setRGB(R * blink, G2 * blink, B2 * blink); }
    const D = (this.deep = this.level.lifts ? clamp01((-1.4 - eye.y) / 3.2) : 0), k = this.condition, s = this.shared, power = k.sun ? k.direct.power : 0;
    s.uFogTint.value.setRGB(...k.fog.color).lerp(DARK.color, D); s.uFogDensity.value = k.fog.density + (DARK.density - k.fog.density) * D; const fill = FILL.night + (FILL.day - FILL.night) * clamp01(k.ambient[1]); s.uFill.value = fill + (FILL.deep - fill) * D; s.uFogSun.value.setRGB(...k.direct.color).multiplyScalar(0.95 * Math.min(1, power / 2.7) * (1 - D));
    if (!this.warming) {
      // The street and the tunnels only see each other through the stairs and the lift shaft.
      const mouth = MOUTHS.some((m) => Math.hypot(eye.x - m.x, eye.z - m.z) < m.r), reach = 2.9 / (s.uFogDensity.value * 1.3) + s.uFogClear.value;
      for (const z of this.zones) z.group.visible = z.deep ? eye.y < -0.5 || mouth : eye.y > -2.6 || mouth;
      for (const c of this.chunks) c.mesh.visible = Math.hypot(eye.x - c.centre.x, eye.z - c.centre.z) - c.radius < reach;
      this.outside.visible = eye.y > -2.6;
    }
    this.sun.intensity = power * (1 - D); this.sun.shadow.autoUpdate = this.sun.intensity > 0;
    this.rain.update(eye, time, D);
    // Snap the shadow area to whole texels so edges do not crawl while moving.
    const size = (this.sun.shadow.camera.right * 2) / this.sun.shadow.mapSize.x, snap = (v: number): number => Math.round(v / (size * 8)) * size * 8;
    this.sun.target.position.set(snap(eye.x), 0, snap(eye.z));
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, -70);
    const p = g.player, f = dirFrom(p.yaw + p.aimYaw * 0.6, p.pitch), r = rightOf(p.yaw);
    const beam = p.beam; this.torch.intensity = p.torch && !p.dead ? (beam ? 60 : 26) : 0; this.torch.distance = beam ? 55 : 34; this.torch.angle = beam ? 0.36 : 0.42; this.torch.position.set(eye.x + r.x * 0.16, eye.y - 0.24, eye.z + r.z * 0.16); this.torch.target.position.set(eye.x + f.x * 9, eye.y + f.y * 9 - 0.1, eye.z + f.z * 9);
  }
}

/** How much an unlit room still shows, by day, at night and underground. */
const FILL = { day: 0.014, night: 0.004, deep: 0.004 };

function skyMaterial(macro: Texture): ShaderMaterial {
  const c = (): IUniform => ({ value: new Color() }), u: Record<string, IUniform> = { uSunDir: { value: new Vector3() }, uSun: c(), uZenith: c(), uHorizon: c(), uFogTint: c(), uPower: { value: 1 }, uClouds: { value: 1 }, uMacro: { value: macro }, uTime: { value: 0 } };
  return new ShaderMaterial({
    uniforms: u, side: BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: /* glsl */ `varying vec3 vDir; uniform vec3 uSunDir, uSun, uZenith, uHorizon, uFogTint; uniform float uPower, uTime, uClouds; uniform sampler2D uMacro;
      void main() {
        vec3 d = normalize(vDir); float up = max(d.y, 0.0), s = max(0.0, -dot(d, uSunDir));
        vec3 c = mix(uHorizon, uZenith, pow(up, 0.55)) + uSun * (pow(s, 6.0) * 0.9 * (1.0 - pow(up, 0.55) * 0.5) + pow(s, 900.0) * 14.0);
        vec2 q = d.xz / (up + 0.16);
        float n = texture2D(uMacro, q * 0.055 + uTime * 0.0004).r * 0.62 + texture2D(uMacro, q * 0.16 - uTime * 0.0007).g * 0.38;
        float cloud = smoothstep(0.42 - (uClouds - 1.0) * 0.3, 0.6 - (uClouds - 1.0) * 0.16, n) * smoothstep(0.0, 0.16, up) * min(1.0, uClouds * 1.4);
        vec3 under = (uHorizon * (0.42 + max(0.0, uClouds - 1.0) * 0.55) + uSun * 1.25 * (pow(s, 2.2) * 0.8 + 0.04)) * (1.25 - smoothstep(0.5, 0.74, n) * 0.75);
        c = mix(c, under, cloud * 0.88);
        c = mix(uFogTint + uSun * pow(s, 5.0) * 0.5, c, smoothstep(-0.02, 0.2, d.y));
        gl_FragColor = vec4(c * uPower, 1.0);
      }`,
  });
}

