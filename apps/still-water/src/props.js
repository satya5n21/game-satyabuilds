// Everything that is not the tiled shell or the water: lights, furniture, fountain, dust.
import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WATER } from './config.js';
import { env, litMaterial } from './materials.js';
import { SUN_OFFSET } from './lightmap.js';
import { makeSoftDot, makeStripeTexture } from './textures.js';
import { mulberry32 } from './rng.js';

const tmp = new Object3D();

export class Props {
  constructor(scene, L) {
    this.scene = scene;
    this.L = L;
    this.colliders = [];
    this.seats = [];
    this.floats = [];
    this.updaters = [];
    this.sunBeams = null;
    this.materials = {};

    this.buildLamps();
    this.buildSkylights();
    this.buildPoolLights();
    this.buildLoungers();
    this.buildLadders();
    this.buildBuoys();
    this.buildFloats();
    this.buildFountain();
    this.buildPortal();
    this.buildDust();
  }

  buildLamps() {
    const lamps = this.L.lamps.filter((l) => l.w > 0);
    const geo = new BoxGeometry(1, 0.04, 1);
    const mat = new MeshBasicMaterial({ color: new Color(3, 2.7, 2.1) });
    const mesh = new InstancedMesh(geo, mat, lamps.length);
    lamps.forEach((l, k) => {
      tmp.position.set(l.x, l.y, l.z);
      tmp.scale.set(l.w, 1, l.d);
      tmp.rotation.set(0, 0, 0);
      tmp.updateMatrix();
      mesh.setMatrixAt(k, tmp.matrix);
    });
    this.scene.add(mesh);
    this.materials.lamp = mat;

    // A thin frame around each panel so they read as fixtures.
    const frameGeo = new BoxGeometry(1, 0.02, 1);
    const frameMat = litMaterial({ color: 0xe8e2d8, roughness: 0.6 }, false);
    const frames = new InstancedMesh(frameGeo, frameMat, lamps.length);
    lamps.forEach((l, k) => {
      tmp.position.set(l.x, l.y + 0.012, l.z);
      tmp.scale.set(l.w + 0.12, 1, l.d + 0.12);
      tmp.updateMatrix();
      frames.setMatrixAt(k, tmp.matrix);
    });
    this.scene.add(frames);
  }

  buildSkylights() {
    const sk = this.L.skylights;
    if (!sk.length) return;
    const panelMat = new MeshBasicMaterial({ color: new Color(4, 2.7, 1.4) });
    this.materials.sky = panelMat;
    const panels = new InstancedMesh(new PlaneGeometry(1, 1), panelMat, sk.length);
    const mullionMat = litMaterial({ color: 0xd9cfc0, roughness: 0.7 }, false);
    const mullions = new InstancedMesh(new BoxGeometry(1, 0.08, 0.08), mullionMat, sk.length * 2);
    sk.forEach((s, k) => {
      tmp.position.set(s.x, s.y, s.z);
      tmp.rotation.set(Math.PI / 2, 0, 0);
      tmp.scale.set(s.w, s.d, 1);
      tmp.updateMatrix();
      panels.setMatrixAt(k, tmp.matrix);
      tmp.rotation.set(0, 0, 0);
      tmp.scale.set(s.w, 1, 1);
      tmp.position.set(s.x, s.y - 0.04, s.z);
      tmp.updateMatrix();
      mullions.setMatrixAt(k * 2, tmp.matrix);
      tmp.rotation.set(0, Math.PI / 2, 0);
      tmp.updateMatrix();
      mullions.setMatrixAt(k * 2 + 1, tmp.matrix);
    });
    this.scene.add(panels, mullions);

    // Sun shafts: slanted additive prisms from each skylight down to the water.
    const geos = [];
    for (const s of sk) {
      const g = new BoxGeometry(1, 1, 1).toNonIndexed();
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const top = p.getY(i) > 0;
        const lx = p.getX(i) * (s.w - 0.3);
        const lz = p.getZ(i) * (s.d - 0.3);
        if (top) p.setXYZ(i, s.x + lx, s.y - 0.05, s.z + lz);
        else p.setXYZ(i, s.x + SUN_OFFSET.x + lx * 1.15, WATER, s.z + SUN_OFFSET.z + lz * 1.15);
      }
      g.computeVertexNormals();
      geos.push(g);
    }
    const beamMat = new ShaderMaterial({
      uniforms: { uTime: env.uTime, uColor: { value: new Color(1, 0.7, 0.4) }, uIntensity: { value: 1 }, uTop: { value: 10.7 } },
      vertexShader: /* glsl */ `
        varying vec3 vW; varying vec3 vN;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uIntensity; uniform float uTime; uniform float uTop;
        varying vec3 vW; varying vec3 vN;
        void main() {
          vec3 V = normalize(cameraPosition - vW);
          float facing = pow(abs(dot(normalize(vN), V)), 2.0);
          float h = clamp(vW.y / uTop, 0.0, 1.0);
          float a = facing * smoothstep(0.0, 0.45, h) * (0.55 + 0.45 * h);
          float n = 0.78 + 0.22 * sin(vW.x * 1.7 + vW.z * 1.3 + uTime * 0.3) * sin(vW.y * 0.9 - uTime * 0.2);
          gl_FragColor = vec4(uColor * a * n * uIntensity * 0.2, 1.0);
        }`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    });
    const beams = new Mesh(mergeGeometries(geos), beamMat);
    beams.renderOrder = 3;
    beams.frustumCulled = false;
    this.scene.add(beams);
    this.sunBeams = beamMat;
  }

  buildPoolLights() {
    const g = this.L.grid;
    const spots = [];
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (let z = 0; z < g.H; z++) {
      for (let x = 0; x < g.W; x++) {
        if (g.isSolid(x, z)) continue;
        const f = g.floor[g.i(x, z)];
        if (f > -1.5) continue;
        for (const [dx, dz] of dirs) {
          const nf = g.cellFloor(x + dx, z + dz);
          if (nf - f < 0.9) continue;
          if ((x * 7 + z * 13 + dx * 3 + dz * 5) % 5 !== 0) continue;
          const ex = x + 0.5 + dx * 0.495;
          const ez = z + 0.5 + dz * 0.495;
          spots.push({ x: ex, y: f + 0.75, z: ez, dx: -dx, dz: -dz });
        }
      }
    }
    const mat = new MeshBasicMaterial({ color: new Color(1, 1.6, 1.6) });
    this.materials.poolLight = mat;
    const mesh = new InstancedMesh(new CircleGeometry(0.13, 20), mat, spots.length);
    const look = new Vector3();
    spots.forEach((s, k) => {
      tmp.position.set(s.x, s.y, s.z);
      tmp.scale.set(1, 1, 1);
      look.set(s.x + s.dx, s.y, s.z + s.dz);
      tmp.lookAt(look);
      tmp.updateMatrix();
      mesh.setMatrixAt(k, tmp.matrix);
    });
    this.scene.add(mesh);
  }

  buildLoungers() {
    const frameMat = litMaterial({ color: 0xf4f1ea, roughness: 0.35, metalness: 0.1 });
    const cushions = {
      teal: litMaterial({ map: makeStripeTexture('#5fb7b0', '#f3ece0'), roughness: 0.8 }),
      coral: litMaterial({ map: makeStripeTexture('#ee9a7f', '#f6eee2'), roughness: 0.8 }),
      cream: litMaterial({ map: makeStripeTexture('#e9d6b5', '#f8f2e7'), roughness: 0.8 }),
    };
    const frameGeo = mergeGeometries([
      ...[
        [-0.32, -0.8],
        [0.32, -0.8],
        [-0.32, 0.85],
        [0.32, 0.85],
      ].map(([x, z]) => new BoxGeometry(0.05, 0.3, 0.05).translate(x, 0.15, z)),
      new BoxGeometry(0.72, 0.05, 1.8).translate(0, 0.31, 0.02),
    ]);
    const seatGeo = new BoxGeometry(0.66, 0.08, 1.15).translate(0, 0.38, 0.33);
    const backGeo = new BoxGeometry(0.66, 0.08, 0.72);
    backGeo.translate(0, 0, -0.36);
    backGeo.rotateX(0.62);
    backGeo.translate(0, 0.38, -0.22);
    const cushionGeo = mergeGeometries([seatGeo, backGeo]);
    // Stripes run along the length of the cushion.
    const uv = cushionGeo.attributes.uv;
    const pos = cushionGeo.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + 0.33) * 1.2, pos.getZ(i));

    for (const l of this.L.loungers) {
      const grp = new Group();
      grp.add(new Mesh(frameGeo, frameMat));
      grp.add(new Mesh(cushionGeo, cushions[l.color] || cushions.cream));
      grp.position.set(l.x, l.y, l.z);
      grp.rotation.y = l.rot;
      this.scene.add(grp);

      const fx = Math.sin(l.rot);
      const fz = Math.cos(l.rot);
      const halfX = Math.abs(fx) * 0.98 + Math.abs(fz) * 0.38;
      const halfZ = Math.abs(fz) * 0.98 + Math.abs(fx) * 0.38;
      this.colliders.push({ minX: l.x - halfX, maxX: l.x + halfX, minZ: l.z - halfZ, maxZ: l.z + halfZ, top: l.y + 0.45 });
      this.seats.push({
        kind: 'seat',
        x: l.x,
        z: l.z,
        y: l.y,
        rot: l.rot,
        // Eye position when reclined, near the head end of the lounger.
        eye: new Vector3(l.x - fx * 0.5, l.y + 0.98, l.z - fz * 0.5),
        // Where you stand up to: beside the lounger.
        stand: new Vector3(l.x + fz * 0.85, l.y, l.z - fx * 0.85),
        center: new Vector3(l.x, l.y + 0.5, l.z),
      });
    }
  }

  buildLadders() {
    const chrome = litMaterial({ color: 0xffffff, roughness: 0.12, metalness: 1.0, envMapIntensity: 1.4 });
    const rails = [];
    for (const side of [-0.26, 0.26]) {
      const curve = new CatmullRomCurve3([
        new Vector3(side, 0.05, -0.38),
        new Vector3(side, 0.72, -0.34),
        new Vector3(side, 0.95, -0.12),
        new Vector3(side, 0.8, 0.08),
        new Vector3(side, 0.2, 0.1),
        new Vector3(side, -1.25, 0.1),
      ]);
      rails.push(new TubeGeometry(curve, 40, 0.022, 8, false));
    }
    for (const y of [-0.25, -0.6, -0.95]) rails.push(new BoxGeometry(0.52, 0.03, 0.07).translate(0, y, 0.12));
    const geo = mergeGeometries(rails);
    for (const l of this.L.ladders) {
      const m = new Mesh(geo, chrome);
      m.position.set(l.x, 0, l.z);
      m.rotation.y = l.rot;
      this.scene.add(m);
    }
  }

  buildBuoys() {
    const geo = new TorusGeometry(0.3, 0.075, 12, 40);
    const pos = geo.attributes.position;
    const colors = [];
    const coral = new Color(0xf08a6c);
    const white = new Color(0xfbf7f0);
    for (let i = 0; i < pos.count; i++) {
      const a = Math.atan2(pos.getY(i), pos.getX(i));
      const seg = Math.floor(((a + Math.PI) / (Math.PI * 2)) * 8 + 0.5) % 2;
      const c = seg ? coral : white;
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new Float32BufferAttribute(colors, 3));
    const mat = litMaterial({ vertexColors: true, roughness: 0.55 });
    for (const b of this.L.buoys) {
      const m = new Mesh(geo, mat);
      m.position.set(b.x, b.y, b.z);
      m.rotation.y = b.rot;
      m.translateZ(0.075);
      this.scene.add(m);
    }
  }

  buildFloats() {
    const colors = { pink: 0xf6b3c3, mint: 0xa8e6cf, lemon: 0xf8e38b };
    const geo = new TorusGeometry(0.42, 0.15, 14, 36).rotateX(Math.PI / 2);
    for (const f of this.L.floats) {
      const m = new Mesh(geo, litMaterial({ color: colors[f.color], roughness: 0.3 }));
      m.position.set(f.x, WATER + 0.05, f.z);
      this.scene.add(m);
      const rng = mulberry32(Math.floor(f.x * 31 + f.z * 17));
      this.floats.push({ mesh: m, x: f.x, z: f.z, vx: 0, vz: 0, phase: rng() * 10, spin: (rng() - 0.5) * 0.2 });
    }
  }

  buildFountain() {
    const f = this.L.fountain;
    if (!f) return;
    const grp = new Group();
    // Spout: a short chrome pipe from the wall with a tiled backing plate.
    const chrome = litMaterial({ color: 0xffffff, roughness: 0.15, metalness: 1, envMapIntensity: 1.3 });
    const plate = new Mesh(new BoxGeometry(1.2, 1.2, 0.06), litMaterial({ color: 0x9fd3cf, roughness: 0.3 }));
    plate.position.set(f.x, f.y, f.z + 0.03);
    const pipe = new Mesh(new CylinderGeometry(0.07, 0.08, 0.4, 16).rotateX(Math.PI / 2), chrome);
    pipe.position.set(f.x, f.y, f.z + 0.22);
    grp.add(plate, pipe);

    // The falling stream follows a parabola from the spout to the pool.
    const pts = [];
    const z0 = f.z + 0.4;
    const z1 = f.hitZ;
    for (let k = 0; k <= 16; k++) {
      const t = k / 16;
      pts.push(new Vector3(f.x, f.y - (f.y - WATER) * t * t, z0 + (z1 - z0) * t));
    }
    const streamGeo = new TubeGeometry(new CatmullRomCurve3(pts), 48, 0.075, 12, false);
    const streamMat = new ShaderMaterial({
      uniforms: { uTime: env.uTime, uColor: env.uShallow, uLamp: env.uLampColor },
      vertexShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vN; varying vec3 vW;
        void main() {
          vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
          vN = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform vec3 uColor; uniform vec3 uLamp;
        varying vec2 vUv; varying vec3 vN; varying vec3 vW;
        void main() {
          float s = sin(vUv.x * 70.0 - uTime * 16.0 + sin(vUv.y * 18.85) * 1.5) * 0.5 + 0.5;
          float s2 = sin(vUv.x * 23.0 - uTime * 9.0 + vUv.y * 12.0) * 0.5 + 0.5;
          vec3 V = normalize(cameraPosition - vW);
          float fres = pow(1.0 - abs(dot(normalize(vN), V)), 2.0);
          vec3 c = mix(uColor * 1.2, vec3(1.6), s * 0.6 + fres * 0.5) * (0.7 + uLamp * 0.5);
          gl_FragColor = vec4(c, 0.35 + 0.35 * s * s2 + fres * 0.3);
        }`,
      transparent: true,
      depthWrite: false,
    });
    grp.add(new Mesh(streamGeo, streamMat));

    // Foam where it lands.
    const foamMat = new ShaderMaterial({
      uniforms: { uTime: env.uTime },
      vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; varying vec2 vUv;
        void main() {
          vec2 d = vUv - 0.5; float r = length(d) * 2.0; float a = atan(d.y, d.x);
          float rings = sin(r * 22.0 - uTime * 6.0 + sin(a * 5.0 + uTime) * 1.5) * 0.5 + 0.5;
          float alpha = smoothstep(1.0, 0.2, r) * (0.25 + 0.5 * rings) * 0.8;
          gl_FragColor = vec4(vec3(1.4), alpha);
        }`,
      transparent: true,
      depthWrite: false,
    });
    const foam = new Mesh(new CircleGeometry(0.8, 32).rotateX(-Math.PI / 2), foamMat);
    foam.position.set(f.x, WATER + 0.012, z1);
    foam.renderOrder = 2;
    grp.add(foam);
    this.scene.add(grp);
    this.fountainHit = new Vector3(f.x, WATER, z1);
  }

  buildPortal() {
    const p = this.L.portal;
    if (!p) return;
    const mat = new ShaderMaterial({
      uniforms: { uTime: env.uTime },
      vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; varying vec2 vUv;
        void main() {
          float edge = smoothstep(0.0, 0.3, vUv.x) * smoothstep(1.0, 0.7, vUv.x) * smoothstep(0.0, 0.1, vUv.y) * smoothstep(1.0, 0.75, vUv.y);
          float shimmer = 0.9 + 0.1 * sin(vUv.y * 24.0 + uTime * 1.3) * sin(vUv.x * 11.0 - uTime * 0.8);
          vec3 c = vec3(1.0, 0.97, 0.92) * (1.6 + 2.2 * edge) * shimmer;
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    const m = new Mesh(new PlaneGeometry(p.w, p.h), mat);
    m.position.set(p.x - 0.01, 0.05 + p.h / 2, p.z);
    m.rotation.y = -Math.PI / 2;
    this.scene.add(m);
    this.portal = { kind: 'portal', center: new Vector3(p.x - 0.6, 1.4, p.z) };
  }

  buildDust() {
    const dot = makeSoftDot();
    const make = (count, box, size, color, speed) => {
      const pos = new Float32Array(count * 3);
      const phase = new Float32Array(count);
      const rng = mulberry32(count * 7 + Math.floor(box[0]));
      for (let i = 0; i < count; i++) {
        pos[i * 3] = box[0] + rng() * (box[3] - box[0]);
        pos[i * 3 + 1] = box[1] + rng() * (box[4] - box[1]);
        pos[i * 3 + 2] = box[2] + rng() * (box[5] - box[2]);
        phase[i] = rng();
      }
      const geo = new BufferGeometry();
      geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
      geo.setAttribute('aPhase', new Float32BufferAttribute(phase, 1));
      const mat = new ShaderMaterial({
        uniforms: {
          uTime: env.uTime,
          uSize: { value: size },
          uColor: { value: color },
          uSpeed: { value: speed },
          uMap: { value: dot },
          uPixelRatio: { value: 1 },
        },
        vertexShader: /* glsl */ `
          uniform float uTime; uniform float uSize; uniform float uSpeed; uniform float uPixelRatio;
          attribute float aPhase; varying float vAlpha;
          void main() {
            vec3 p = position;
            float t = uTime * uSpeed;
            p.x += sin(t * 0.07 + aPhase * 6.28) * 0.7;
            p.y += sin(t * 0.05 + aPhase * 3.1) * 0.5;
            p.z += cos(t * 0.06 + aPhase * 4.0) * 0.7;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_PointSize = uSize * uPixelRatio * (300.0 / max(0.5, -mv.z));
            vAlpha = smoothstep(36.0, 4.0, -mv.z) * (0.45 + 0.55 * sin(uTime * 0.7 + aPhase * 20.0));
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor; uniform sampler2D uMap; varying float vAlpha;
          void main() {
            float a = texture2D(uMap, gl_PointCoord).a;
            gl_FragColor = vec4(uColor * a * max(vAlpha, 0.0), a * max(vAlpha, 0.0));
          }`,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      });
      const pts = new Points(geo, mat);
      pts.frustumCulled = false;
      pts.renderOrder = 4;
      this.scene.add(pts);
      return mat;
    };
    this.dustMats = [];
    const warm = new Color(1, 0.85, 0.6);
    this.dustColor = warm;
    this.dustMats.push(make(900, [99, 0.3, 32, 143, 9.5, 78], 0.05, warm, 1));
    this.dustMats.push(make(260, [7, 0.3, 41, 43, 3.2, 71], 0.035, warm, 1));
    this.steamColor = new Color(0.22, 0.2, 0.18);
    for (const s of this.L.steam) {
      this.dustMats.push(make(140, [s.x - s.r, 0.0, s.z - s.r, s.x + s.r, 2.4, s.z + s.r], 1.1, this.steamColor, 3));
    }
  }

  setPixelRatio(pr) {
    for (const m of this.dustMats) m.uniforms.uPixelRatio.value = pr;
  }

  applyPreset(p) {
    this.materials.lamp.color.setRGB(...p.lampPanel);
    if (this.materials.sky) this.materials.sky.color.setRGB(...p.skyPanel);
    this.materials.poolLight.color.setRGB(...p.poolLight);
    if (this.sunBeams) {
      this.sunBeams.uniforms.uColor.value.setRGB(...p.beam);
      this.sunBeams.uniforms.uIntensity.value = p.beamIntensity;
    }
    this.dustColor.setRGB(...p.dust);
  }

  // Floats drift on a gentle swirl and stay on water that is deep enough.
  update(dt, time, current) {
    const g = this.L.grid;
    for (const f of this.floats) {
      const c = current(f.x, f.z, time);
      f.vx += (c.x * 0.35 - f.vx) * Math.min(1, dt * 0.5);
      f.vz += (c.z * 0.35 - f.vz) * Math.min(1, dt * 0.5);
      const nx = f.x + f.vx * dt;
      const nz = f.z + f.vz * dt;
      const ok = (x, z) => {
        for (const [ox, oz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
          if (!g.isWater(Math.floor(x + ox), Math.floor(z + oz))) return false;
        }
        return true;
      };
      if (ok(nx, f.z)) f.x = nx;
      else f.vx *= -0.5;
      if (ok(f.x, nz)) f.z = nz;
      else f.vz *= -0.5;
      f.mesh.position.set(f.x, WATER + 0.06 + Math.sin(time * 1.3 + f.phase) * 0.015, f.z);
      f.mesh.rotation.y += f.spin * dt;
      f.mesh.rotation.x = Math.sin(time * 0.9 + f.phase) * 0.04;
      f.mesh.rotation.z = Math.cos(time * 1.1 + f.phase) * 0.04;
    }
  }
}

