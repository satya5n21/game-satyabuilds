// A glass tube looping through a space station, with a planet turning outside. The song decides the
// route (path.js), the station is built along it (station.js), space.js paints what lies beyond, and
// this file flies the camera and ship through and finishes the picture.
//
// The world is drawn around the ship: the shaders subtract the ship's position from the path before
// anything else, so a tube several kilometres long never runs out of floating-point precision.

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { mod } from './chart.js';
import { ANGLE, R, bentGlow, instanced, makeShared, uploadPath } from './bend.js';
import { buildPath } from './path.js';
import { Pieces, RIDE } from './pieces.js';
import { Ship } from './ship.js';
import { Space } from './space.js';
import { Station } from './station.js';

export { R };
const RANGE = 430; // how much of the station is worth drawing
const TRAIL = 30;

export class World {
  constructor(canvas) {
    const attrs = { alpha: false, antialias: false, depth: true, stencil: false, powerPreference: 'high-performance' };
    const context = canvas.getContext('webgl2', attrs);
    if (!context) throw new Error('WebGL 2 is not available');
    this.renderer = new THREE.WebGLRenderer({ canvas, context, ...attrs });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.info.autoReset = false;
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV; // reading the logs back makes players wait
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.15, 12000);
    this.shared = makeShared();
    this.space = new Space(this.renderer);
    this.station = new Station(this.shared);
    this.pieces = new Pieces(this.shared);
    this.ship = new Ship(this.shared);
    this.scene.add(this.space.group, this.station.group, this.pieces.group, this.ship.rider);

    this.sun = new THREE.DirectionalLight('#fff', 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const s = this.sun.shadow.camera;
    [s.left, s.right, s.top, s.bottom, s.near, s.far] = [-36, 36, 36, -36, 1, 160];
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.04;
    this.fill = new THREE.AmbientLight('#fff', 0.75);
    this.scene.add(this.sun, this.sun.target, this.fill);

    this.theta = 0;
    this.camTheta = 0;
    this.shake = 0;
    this.punch = 0;
    this.fov = 72;
    this.offset = { x: 0, y: 0 };
    this.history = [];
    this.maxDpr = matchMedia('(pointer: coarse)').matches ? 1.5 : 2;
    this.frustum = new THREE.Frustum();
    this._buildTrail();
    this._buildConfetti();

    // The picture is made in high dynamic range, so the sun and light strips really are brighter.
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.5, 1.0);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.resize();
  }

  _buildTrail() {
    const g = new THREE.BufferGeometry();
    const idx = [];
    for (let i = 0; i < TRAIL - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    this.trailPos = new Float32Array(TRAIL * 6);
    g.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aFade', new THREE.Float32BufferAttribute(Array.from({ length: TRAIL * 2 }, (_, i) => 1 - (i >> 1) / (TRAIL - 1)), 1));
    g.setAttribute('aSide', new THREE.Float32BufferAttribute(Array.from({ length: TRAIL * 2 }, (_, i) => (i % 2) * 2 - 1), 1));
    g.setIndex(idx);
    this.trail = new THREE.Mesh(g, bentGlow(this.shared, {
      vars: 'varying float vFade, vSide;', pars: 'attribute float aFade, aSide;',
      vertex: 'vFade = aFade; vSide = aSide; vAhead = 0.0; float d = p.z; p.z = 0.0; bend(p, n, d);',
      fragment: 'void main() { gl_FragColor = vec4(mix(vec3(0.2, 0.55, 1.0), uGlow, 0.45) * vFade * vFade * smoothstep(0.24, 0.0, abs(abs(vSide) - 0.76)) * (1.1 + 0.8 * uBeat), 1.0); }', // one line per engine
    }));
    this.trail.frustumCulled = false;
    this.trail.renderOrder = 6;
    this.scene.add(this.trail);
  }

  _buildConfetti() {
    const n = (this.bitN = 260);
    this.bits = Array.from({ length: n }, () => ({ life: 0 }));
    this.bitPos = new Float32Array(n * 3);
    this.bitSpin = new Float32Array(n * 2); // angle, size
    this.bitCol = new Float32Array(n * 3);
    this.confetti = instanced(new THREE.PlaneGeometry(1, 0.62), { iPos: [this.bitPos, 3, true], iSpin: [this.bitSpin, 2, true], iCol: [this.bitCol, 3, true] }, n, bentGlow(this.shared, {
      vars: 'varying vec3 vCol;', pars: 'attribute vec3 iPos, iCol; attribute vec2 iSpin;',
      vertex: `float a = iSpin.x; vCol = iCol * (0.75 + 0.6 * abs(cos(a * 1.7))); vAhead = iPos.z - uDist;
        p *= iSpin.y; p.xy = spin(p.xy, a); p.yz = spin(p.yz, a * 1.7); p.xy += iPos.xy; carry(p, n, iPos.z);`,
      fragment: 'void main() { gl_FragColor = vec4(vCol, 1.0); }',
      transparent: false, depthWrite: true, blending: THREE.NoBlending,
    }));
    this.scene.add(this.confetti);
    this.bitNext = 0;
  }

  /** Throws confetti. Colours are any CSS colour, or 'note', 'light', 'paint' for the section's own. */
  burst({ count, theta, dist, height = RIDE, speed = 9, size = 0.3, colors, spread = 1, forward = 0, ring = 0 }) {
    const tones = colors.map((x) => new THREE.Color(this.palette?.[x] ?? x));
    const ox = Math.sin(theta);
    const oy = -Math.cos(theta);
    for (let i = 0; i < count; i++) {
      const s = this.bits[this.bitNext];
      const at = this.bitNext;
      this.bitNext = (this.bitNext + 1) % this.bitN;
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.35 + Math.random() * 0.8);
      const rad = ring * Math.sqrt(0.15 + Math.random() * 0.85);
      s.x = ring ? Math.cos(a) * rad : ox * (R - height) + (Math.random() - 0.5) * spread;
      s.y = ring ? Math.sin(a) * rad : oy * (R - height) + (Math.random() - 0.5) * spread;
      s.d = dist + (Math.random() - 0.5) * 0.6;
      s.vx = Math.cos(a) * v;
      s.vy = Math.sin(a) * v;
      s.vd = forward * (0.6 + Math.random() * 0.8);
      s.life = s.max = 0.4 + Math.random() * 0.5;
      s.size = size * (0.5 + Math.random());
      s.a = Math.random() * 6;
      s.va = (Math.random() - 0.5) * 16;
      tones[i % tones.length].toArray(this.bitCol, at * 3);
    }
    this.confetti.geometry.attributes.iCol.needsUpdate = true;
  }

  _stepConfetti(dt) {
    this.bits.forEach((s, i) => {
      if (s.life > 0) {
        s.life -= dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        // Bounce off the glass.
        const r = Math.hypot(s.x, s.y);
        if (r > R - 0.2) {
          const out = (s.x * s.vx + s.y * s.vy) / r;
          if (out > 0) { s.vx -= (1.6 * out * s.x) / r; s.vy -= (1.6 * out * s.y) / r; }
          s.x *= (R - 0.2) / r;
          s.y *= (R - 0.2) / r;
        }
        s.d += s.vd * dt;
        s.a += s.va * dt;
        this.bitPos.set([s.x, s.y, s.d], i * 3);
        this.bitSpin[i * 2] = s.a;
      }
      this.bitSpin[i * 2 + 1] = s.life > 0 ? s.size * Math.min(1, (s.life / s.max) * 1.6) : 0;
    });
    this.confetti.geometry.attributes.iPos.needsUpdate = true;
    this.confetti.geometry.attributes.iSpin.needsUpdate = true;
  }

  // ---------------------------------------------------------------- a song

  /**
   * Compiles every shader side by side in the background, so a first visit does not freeze while
   * the browser works through them one by one. Resolves when the first frame can be drawn.
   */
  async warm(chart, calm) {
    const { renderer, scene, camera } = this;
    // The reflections' format is baked into the shaders, so stand in a blank one until there is a sky.
    scene.environment = this.space.pmrem.fromScene(new THREE.Scene(), 0, 1, 10).texture;
    this._lay(chart, calm);
    const card = new THREE.PlaneGeometry(1, 1);
    const extras = new THREE.Scene();
    extras.add(...this.space.samples());
    for (const m of [this.bloom.materialHighPassFilter, ...this.bloom.separableBlurMaterials, this.bloom.compositeMaterial]) extras.add(new THREE.Mesh(card, m));
    // Shadows are drawn from the far side of anything single-sided, which is a different program.
    const depths = new Set();
    scene.traverse((o) => { if (o.userData.cast || o.castShadow) { if (o.customDepthMaterial) depths.add(o.customDepthMaterial); } });
    for (const m of depths) {
      if (m.side === THREE.FrontSide) m.side = THREE.BackSide;
      extras.add(new THREE.Mesh(card, m));
    }
    // Off-screen targets use other output settings than the screen, so compile as if drawing to one.
    renderer.setRenderTarget(this.composer.renderTarget1);
    const jobs = [renderer.compileAsync(scene, camera), renderer.compileAsync(extras, camera)];
    renderer.setRenderTarget(null);
    await Promise.all(jobs);
  }

  /** @param calm lays a much straighter route */
  setChart(chart, calm = false) {
    this._lay(chart, calm);
    const sky = this.space.use(chart.track.sky);
    this.scene.environment = sky.env;
    this.scene.environmentIntensity = 1.5;
    this.sun.color.copy(sky.def.sun);
    this.sun.intensity = sky.def.sunPower * 0.55;
  }

  _lay(chart, calm) {
    this.chart = chart;
    this.path = buildPath(chart, calm);
    uploadPath(this.shared, this.path);
    this.station.build(chart, this.path);
    this.pieces.build(chart);
    this.bits.forEach((s) => { s.life = 0; });
    this.history.length = 0;
  }

  setPalette(p) {
    this.palette = p;
    this.glow = new THREE.Color(p.light);
    this.cueTone = new THREE.Color(p.note);
  }

  /** Turns the ship to `lane` the short way round, so a restart never unwinds a whole song of turns. */
  settle(lane) {
    const full = Math.PI * 2;
    const shift = full * Math.round((this.theta - lane * ANGLE) / full);
    this.theta -= shift;
    this.camTheta -= shift;
    this.history.length = 0;
  }

  takeNote(i) {
    this.pieces.takeNote(i);
    this.shared.uFlash.value = 1;
    this.burst({ count: 7, theta: this.theta, dist: this.shared.uDist.value + 0.6, speed: 6, size: 0.17, spread: 0.5, forward: 26, colors: ['note', '#ffffff'] });
  }

  /** The star itself goes dark in pieces.js; this knocks a few dull chips off it. */
  missNote(lane) {
    this.burst({ count: 6, theta: lane * ANGLE, dist: this.shared.uDist.value + 1, speed: 3.5, size: 0.16, spread: 0.5, forward: 40, colors: ['#4b5262', '#2a2f3a'] });
  }

  breakBlock(ring, lane) {
    this.pieces.breakBlock(ring, lane);
    this.burst({ count: 26, theta: this.theta, dist: this.shared.uDist.value + 0.5, speed: 12, size: 0.42, spread: 2.4, forward: 20, colors: ['#e8321f', '#f4f3ee'] });
    this.shake = 1;
  }

  openGate(i, perfect) {
    this.pieces.openGate(i);
    if (perfect === null) {
      this.shake = Math.max(this.shake, 0.7);
      return;
    }
    this.burst({
      count: perfect ? 64 : 30, theta: 0, dist: this.chart.dist(this.chart.gates[i].t), ring: R * 0.92,
      speed: perfect ? 10 : 6, size: 0.4, forward: 46, colors: ['note', 'light', 'paint', '#ffffff'],
    });
    this.punch = perfect ? 1 : 0.45;
  }

  wave() {
    this.shared.uWave.value = 0;
  }

  crash() {
    this.burst({ count: 40, theta: this.theta, dist: this.shared.uDist.value, speed: 9, size: 0.34, spread: 1, forward: 14, colors: ['#f4f3ee', '#ff5230', '#8b96a3', '#ffd23f'] });
  }

  resize() {
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.w, this.h, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(this.w, this.h);
    this.space.stars.material.uniforms.uDpr.value = dpr;
  }

  /** Gives up detail on machines that struggle. Returns false once there is nothing left to give. */
  ease() {
    const dpr = Math.min(this.maxDpr, window.devicePixelRatio || 1);
    if (this.sun.castShadow && dpr <= 1.25) {
      this.sun.castShadow = false;
      return true;
    }
    if (dpr <= 0.75) return false;
    this.maxDpr = Math.max(0.75, dpr * 0.75);
    this.resize();
    return true;
  }

  /** The tube's frame at distance d, relative to the ship's place on the centreline. */
  _at(d, pos, quat) {
    this.path.at(d, P, Q);
    pos.set(P[0], P[1], P[2]).sub(this.shared.uOrigin.value);
    quat.set(Q[0], Q[1], Q[2], Q[3]);
  }

  /**
   * @param s { t, dist, lane, kick, beat, riding, cues (0..1 for each gate about to arrive), charging, calm, visible }
   */
  frame(dt, s) {
    const u = this.shared;
    u.uTime.value = s.t;
    u.uDist.value = s.dist;
    u.uKick.value = s.calm ? s.kick * 0.4 : s.kick;
    u.uBeat.value = s.beat;
    u.uLane.value = mod(this.theta / ANGLE);
    u.uFlash.value *= Math.exp(-dt * 9);
    u.uRide.value += ((s.riding ? 1 : 0) - u.uRide.value) * (1 - Math.exp(-dt * 14));
    u.uGlow.value.lerp(this.glow, 1 - Math.exp(-dt * 9));
    if (u.uWave.value > -40) u.uWave.value = u.uWave.value > 150 ? -50 : u.uWave.value + dt * 170;
    this.path.at(s.dist, P, Q);
    u.uOrigin.value.set(P[0], P[1], P[2]);

    const before = this.theta;
    this.theta += (s.lane * ANGLE - this.theta) * (1 - Math.exp(-dt * 24));
    this.camTheta += (this.theta - this.camTheta) * (1 - Math.exp(-dt * (s.calm ? 3.2 : 5.5)));
    const spin = dt > 0 ? (this.theta - before) / dt : 0;

    // The ship
    const th = this.theta;
    const rad = R - RIDE;
    const { rider, body, cues, pool, lamp } = this.ship;
    rider.visible = this.trail.visible = s.visible !== false;
    this._at(s.dist, rider.position, rider.quaternion);
    rider.position.add(V.set(Math.sin(th) * rad, -Math.cos(th) * rad, 0).applyQuaternion(rider.quaternion));
    rider.quaternion.multiply(TURN.setFromAxisAngle(BACK, th));
    body.position.y = Math.sin(s.t * 2.1) * 0.05;
    body.rotation.set(0.05 + 0.1 * u.uRide.value, 0, -Math.max(-0.9, Math.min(0.9, spin * 0.07)));
    body.scale.setScalar(0.88 + 0.12 * u.uFlash.value);
    lamp.intensity = 12 + 10 * u.uKick.value + 14 * u.uFlash.value;
    pool.visible = rider.visible;
    cues.forEach((cue, i) => {
      const near = s.cues[i];
      cue.visible = near !== undefined;
      if (!cue.visible) return;
      cue.scale.setScalar(1.1 + (1 - near) * 2.1);
      cue.material.uniforms.uCue.value = s.charging ? 0 : near;
      cue.material.uniforms.uCol.value.copy(s.charging ? SPENT : this.cueTone);
    });
    this._drawTrail(s, th, rad);
    this.pieces.step(dt, s.dist);
    this._stepConfetti(dt);

    // The camera rides behind on the same side of the tube, catching up a moment after each hop.
    const ct = this.camTheta;
    this.shake *= Math.exp(-dt * 7);
    this.punch *= Math.exp(-dt * 6);
    const sh = s.calm ? 0 : this.shake * 0.32;
    const jx = (Math.random() - 0.5) * sh;
    const jy = (Math.random() - 0.5) * sh;
    const inward = (h, out) => out.set(-Math.sin(ct) * h + jx, Math.cos(ct) * h + jy, 0);
    const { camera } = this;
    this._at(s.dist - 6.1, camera.position, TURN);
    camera.position.add(inward(-R + 2.95, V).applyQuaternion(TURN));
    camera.up.set(-Math.sin(ct), Math.cos(ct), 0).applyQuaternion(TURN);
    this._at(s.dist + 17, LOOK, TURN);
    camera.lookAt(LOOK.add(inward(-R + 2.5, V).applyQuaternion(TURN)));
    const aspect = this.w / this.h;
    const wide = 66 + 9 * Math.min(1.3, s.surge ?? 1);
    const tall = (2 * Math.atan(Math.tan((62 * Math.PI) / 360) / aspect) * 180) / Math.PI;
    this.fov += (Math.min(104, Math.max(wide, tall)) - this.fov) * (1 - Math.exp(-dt * 5));
    camera.fov = this.fov + (s.calm ? 0 : this.punch * 7);
    camera.aspect = aspect;
    if (Math.abs(this.offset.x) + Math.abs(this.offset.y) > 0.5) camera.setViewOffset(this.w, this.h, -this.offset.x, -this.offset.y, this.w, this.h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    this.space.frame(s.t, STILL);
    this.sun.target.position.copy(LOOK);
    this.sun.position.copy(LOOK).addScaledVector(this.space.sunDir, 80);
    this.frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.station.cull(this.frustum, camera.position, u.uOrigin.value, RANGE);
    this.renderer.info.reset();
    this.composer.render(dt);
  }

  /** The trail is where the ship actually was, laid out behind it. */
  _drawTrail(s, th, rad) {
    this.history.unshift({ d: s.dist, th, rad });
    while (this.history.length > 2 && s.dist - this.history[this.history.length - 1].d > 9) this.history.pop();
    let j = 0;
    for (let i = 0; i < TRAIL; i++) {
      const back = 1.1 + i * 0.24;
      while (j < this.history.length - 1 && s.dist - this.history[j].d < back - 1.1) j++;
      // Blend between the two frames either side, or the trail shows the frame rate as kinks.
      const b = this.history[j];
      const a = this.history[Math.max(0, j - 1)];
      const f = a.d > b.d ? Math.min(1, Math.max(0, (a.d - (s.dist - back + 1.1)) / (a.d - b.d))) : 1;
      const pt = a.th + (b.th - a.th) * f;
      const pr = a.rad + (b.rad - a.rad) * f + 0.04;
      const w = 0.52;
      const cx = Math.sin(pt) * pr;
      const cy = -Math.cos(pt) * pr;
      this.trailPos.set([cx - Math.cos(pt) * w, cy - Math.sin(pt) * w, s.dist - back, cx + Math.cos(pt) * w, cy + Math.sin(pt) * w, s.dist - back], i * 6);
    }
    this.trail.geometry.attributes.position.needsUpdate = true;
  }
}

const P = [0, 0, 0];
const Q = [0, 0, 0, 1];
const V = new THREE.Vector3();
const LOOK = new THREE.Vector3();
const BACK = new THREE.Vector3(0, 0, 1);
const TURN = new THREE.Quaternion();
const STILL = new THREE.Quaternion();
const SPENT = new THREE.Color('#5a1f1c'); // the ring while the pulse recharges
const M = new THREE.Matrix4();
