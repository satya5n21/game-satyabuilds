import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Track, HALF_WIDTH, SECTIONS } from './track.js';
import { createSpace, EARTH_RADIUS } from './space.js';
import { createScenery } from './scenery.js';
import { createShip, Trail } from './ship.js';
import { AudioEngine } from './audio.js';

// ---------------------------------------------------------------- setup
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261210);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const $ = (id) => document.getElementById(id);

const STORE = 'space-racer:v1';
const saved = (() => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } })();
const settings = Object.assign({ laps: 3, difficulty: 'normal', volume: 0.8, music: 0.55, bloom: 0.85, best: {} }, saved);
const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch { /* private mode */ } };

const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.3, 160000);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), settings.bloom, 0.55, 0.82);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const track = new Track();
track.build(scene);
const space = createSpace(scene, rng);
const scenery = createScenery(scene, track, rng);
const audio = new AudioEngine();
audio.volume = settings.volume;
audio.musicVolume = settings.music;

// ---------------------------------------------------------------- racers
const PHYS = {
  max: 300, boostMax: 440, accel: 110, brake: 200, coast: 28,
  steer: 170, latDamp: 3.3, centri: 0.5, wall: HALF_WIDTH - 2.2, hover: 1.3,
};
const DIFF = { easy: [0.84, 0.9], normal: [0.91, 0.975], hard: [0.97, 1.025] };
const ROSTER = [
  { name: 'You', hull: 0xe6edf5, accent: 0x38d6ff },
  { name: 'Vega', hull: 0x262b36, accent: 0xff3fb4 },
  { name: 'Kestrel', hull: 0xd27a26, accent: 0xffb340 },
  { name: 'Nova', hull: 0x1d6a48, accent: 0x6dff9e },
  { name: 'Orion', hull: 0x5a2aa8, accent: 0xb987ff },
  { name: 'Lyra', hull: 0xa82626, accent: 0xff5a4a },
];

const racers = ROSTER.map((r, i) => {
  const ship = createShip(r);
  scene.add(ship.group);
  const trail = new Trail(ship.accent, 32, 0.35);
  scene.add(trail.mesh);
  return {
    i, name: r.name, isPlayer: i === 0, ship, trail, color: '#' + new THREE.Color(r.accent).getHexString(),
    d: 0, x: 0, vx: 0, speed: 0, energy: 0.5, padT: 0, padCd: 0, boosting: false, scraping: false,
    steerVis: 0, throttleVis: 0, lapsDone: -1, lapStart: 0, lapTimes: [], finished: false, finishTime: 0,
    skill: 1, topMul: 1, lane: 0, padSeek: false, aiBoostT: 0, bumpCd: 0, pos: new THREE.Vector3(),
  };
});
const player = racers[0];

// ---------------------------------------------------------------- input
const keys = new Set();
const touch = { left: false, right: false, boost: false, brake: false };
const ctl = { steer: 0, throttle: 0, brake: 0, boost: false };
let isTouch = false;

window.addEventListener('keydown', (e) => {
  if (e.repeat) { if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); return; }
  keys.add(e.code);
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (state === 'race' || state === 'countdown') pause(true);
    else if (state === 'paused') pause(false);
  }
  if (e.code === 'KeyC' && (state === 'race' || state === 'countdown')) camMode = (camMode + 1) % 3;
  if (e.code === 'KeyM') audio.toggleMute();
  if (e.code === 'KeyR' && (state === 'paused' || state === 'race')) { pause(false); startRace(); }
  if (e.code === 'Enter' && state === 'title') startRace();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => { keys.clear(); if (state === 'race' || state === 'countdown') pause(true); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && (state === 'race' || state === 'countdown')) pause(true);
});

for (const btn of document.querySelectorAll('[data-touch]')) {
  const k = btn.dataset.touch;
  const on = (e) => { e.preventDefault(); touch[k] = true; btn.classList.add('on'); };
  const off = (e) => { e.preventDefault(); touch[k] = false; btn.classList.remove('on'); };
  btn.addEventListener('pointerdown', on);
  btn.addEventListener('pointerup', off);
  btn.addEventListener('pointercancel', off);
  btn.addEventListener('pointerleave', off);
}
window.addEventListener('touchstart', () => {
  isTouch = true;
  document.body.classList.add('touch');
}, { once: true, passive: true });

function readInput(dt) {
  const k = (c) => keys.has(c);
  let steer = (k('KeyD') || k('ArrowRight') || touch.right ? 1 : 0) - (k('KeyA') || k('ArrowLeft') || touch.left ? 1 : 0);
  let throttle = k('KeyW') || k('ArrowUp') || isTouch ? 1 : 0;
  let brake = k('KeyS') || k('ArrowDown') || touch.brake ? 1 : 0;
  let boost = k('ShiftLeft') || k('ShiftRight') || k('Space') || touch.boost;
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const gp of pads) {
    if (!gp) continue;
    const ax = gp.axes[0] || 0;
    if (Math.abs(ax) > 0.15) steer = ax;
    if (gp.buttons[14]?.pressed) steer = -1;
    if (gp.buttons[15]?.pressed) steer = 1;
    const rt = gp.buttons[7]?.value || 0;
    if (rt > 0.05 || gp.buttons[0]?.pressed) throttle = Math.max(throttle, gp.buttons[0]?.pressed ? 1 : rt);
    const lt = gp.buttons[6]?.value || 0;
    if (lt > 0.05) brake = Math.max(brake, lt);
    if (gp.buttons[2]?.pressed || gp.buttons[5]?.pressed || gp.buttons[1]?.pressed) boost = true;
    if (gp.buttons[9]?.pressed && !gp._startHeld) { if (state === 'race') pause(true); else if (state === 'paused') pause(false); }
    gp._startHeld = gp.buttons[9]?.pressed;
    break;
  }
  // Keyboard steering eases in so taps make small corrections.
  ctl.steer += (steer - ctl.steer) * damp(Math.abs(steer) > Math.abs(ctl.steer) ? 7 : 12, dt);
  ctl.throttle = throttle;
  ctl.brake = brake;
  ctl.boost = boost;
}

// ---------------------------------------------------------------- simulation
const F = track.makeFrame();
const F2 = track.makeFrame();
const L = track.length;

function stepRacer(r, c, dt) {
  track.sample(r.d, F);
  const wantBoost = c.boost && r.energy > 0.01;
  r.boosting = wantBoost || r.padT > 0;
  if (wantBoost) r.energy = Math.max(0, r.energy - 0.3 * dt);
  else r.energy = Math.min(1, r.energy + 0.045 * dt);
  r.padT = Math.max(0, r.padT - dt);
  r.padCd -= dt;

  const top = (r.boosting ? PHYS.boostMax : PHYS.max) * r.topMul;
  if (c.throttle > 0 && r.speed < top) {
    r.speed += PHYS.accel * (r.boosting ? 2.2 : 1) * c.throttle * (1 - 0.55 * (r.speed / top)) * dt;
  } else if (c.throttle <= 0) {
    r.speed -= PHYS.coast * dt;
  }
  if (r.speed > top) r.speed -= ((r.speed - top) * 0.9 + 8) * dt;
  if (c.brake) r.speed -= PHYS.brake * c.brake * dt;
  r.speed = Math.max(0, r.speed);

  const grip = Math.min(1, r.speed / 70);
  r.vx += (c.steer * PHYS.steer * grip - F.k * r.speed * r.speed * PHYS.centri) * dt;
  r.vx -= r.vx * PHYS.latDamp * dt;
  r.x += r.vx * dt;
  r.d += r.speed * dt;

  r.scraping = false;
  r.wallHit = 0;
  if (Math.abs(r.x) > PHYS.wall) {
    const s = Math.sign(r.x);
    r.x = s * PHYS.wall;
    const into = r.vx * s;
    if (into > 0) {
      r.vx = -r.vx * 0.35;
      r.wallHit = into;
      r.speed -= Math.min(r.speed * 0.3, into * 0.9);
    }
    r.scraping = true;
    r.speed -= r.speed * 0.3 * dt;
  }

  if (r.padCd <= 0) {
    for (const pad of track.pads) {
      const dd = track.wrap(r.d - pad.d);
      if (dd >= 0 && dd < 16 && Math.abs(r.x - pad.x) < 5.6) {
        r.padT = 1.3;
        r.energy = Math.min(1, r.energy + 0.14);
        r.padCd = 0.6;
        r.speed = Math.max(r.speed, PHYS.max * r.topMul * 0.95);
        if (r.isPlayer) onPlayerPad();
        break;
      }
    }
  }
  r.steerVis += (c.steer - r.steerVis) * damp(6, dt);
  r.throttleVis += ((c.throttle > 0 ? 1 : 0) - r.throttleVis) * damp(5, dt);
}

const aiCtl = racers.map(() => ({ steer: 0, throttle: 1, brake: 0, boost: false }));
function aiControl(r, dt, demo) {
  const c = aiCtl[r.i];
  track.sample(r.d + 45 + r.speed * 0.35, F2);
  let target = clamp(F2.k * 11000, -12, 12) + r.lane;
  if (r.padSeek) {
    for (const pad of track.pads) {
      const dd = track.wrap(pad.d - r.d);
      if (dd > 15 && dd < 170) { target = pad.x; break; }
    }
  }
  for (const o of racers) {
    if (o === r) continue;
    const dd = track.wrap(o.d - r.d);
    if (dd > 0 && dd < 32 && Math.abs(o.x - target) < 4.6 && o.speed < r.speed + 8) {
      target = o.x + (o.x > 0 ? -6.5 : 6.5);
    }
  }
  target = clamp(target, -16, 16);
  track.sample(r.d, F);
  const ff = (F.k * r.speed * r.speed * PHYS.centri) / PHYS.steer;
  c.steer = clamp((target - r.x) * 0.07 - r.vx * 0.02 + ff, -1, 1);
  c.throttle = 1;
  c.brake = 0;

  r.aiBoostT -= dt;
  if (r.aiBoostT <= 0 && r.energy > 0.55 && Math.abs(F2.k) < 0.0006 && Math.random() < dt * 0.4) r.aiBoostT = 0.8 + Math.random() * 1.2;
  c.boost = r.aiBoostT > 0;

  // Rivals breathe a little so they trade places, and stay within reach of the player.
  let mul = r.skill * (1 + 0.018 * Math.sin(raceTime * 0.27 + r.i * 1.9));
  if (!demo && !player.finished) {
    const gap = player.d - r.d;
    mul *= gap > 0 ? 1 + Math.min(gap / 2200, 0.06) : 1 - Math.min(-gap / 2600, 0.07);
  }
  r.topMul = r.isPlayer ? 0.97 : mul;
  return c;
}

function collide() {
  for (let i = 0; i < racers.length; i++) {
    for (let j = i + 1; j < racers.length; j++) {
      const a = racers[i], b = racers[j];
      const dd = track.wrap(a.d - b.d);
      const dx = a.x - b.x;
      if (Math.abs(dd) > 6 || Math.abs(dx) > 3.6) continue;
      const s = dx === 0 ? (a.i < b.i ? 1 : -1) : Math.sign(dx);
      const overlap = 3.6 - Math.abs(dx);
      a.x += s * overlap * 0.5;
      b.x -= s * overlap * 0.5;
      a.vx += s * 14;
      b.vx -= s * 14;
      if (Math.abs(dx) < 2.4) {
        const behind = dd < 0 ? a : b;
        const ahead = dd < 0 ? b : a;
        if (behind.speed > ahead.speed) {
          const dv = behind.speed - ahead.speed;
          behind.speed -= dv * 0.55;
          ahead.speed += dv * 0.3;
        }
        behind.d -= (6 - Math.abs(dd)) * 0.5;
      }
      if ((a.isPlayer || b.isPlayer) && a.bumpCd <= 0 && b.bumpCd <= 0) {
        audio.bump(0.8);
        shake = Math.max(shake, 0.6);
        a.bumpCd = b.bumpCd = 0.35;
      }
    }
  }
  for (const r of racers) r.bumpCd -= 1 / 60;
}

// ---------------------------------------------------------------- effects
// Speed streaks
const STREAKS = 260;
const streakPos = new Float32Array(STREAKS * 6);
const streakPts = Array.from({ length: STREAKS }, () => new THREE.Vector3(1e9, 0, 0));
const streakGeo = new THREE.BufferGeometry();
streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPos, 3));
const streakMat = new THREE.LineBasicMaterial({ color: new THREE.Color(0.7, 0.9, 1.4), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
const streaks = new THREE.LineSegments(streakGeo, streakMat);
streaks.frustumCulled = false;
scene.add(streaks);

// Sparks
const SPARKS = 220;
const sparkPos = new Float32Array(SPARKS * 3);
const sparkCol = new Float32Array(SPARKS * 3);
const sparkVel = Array.from({ length: SPARKS }, () => new THREE.Vector3());
const sparkLife = new Float32Array(SPARKS);
const sparkGeo = new THREE.BufferGeometry();
sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkCol, 3));
const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({
  size: 0.5, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
}));
sparks.frustumCulled = false;
scene.add(sparks);
let sparkHead = 0;
function emitSparks(p, dir, side, n) {
  for (let k = 0; k < n; k++) {
    const i = sparkHead = (sparkHead + 1) % SPARKS;
    sparkPos.set([p.x, p.y, p.z], i * 3);
    sparkVel[i].copy(dir).multiplyScalar(0.6 + Math.random() * 0.5).addScaledVector(side, (Math.random() - 0.2) * 25)
      .add(new THREE.Vector3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12));
    sparkLife[i] = 0.3 + Math.random() * 0.4;
  }
}
function updateSparks(dt) {
  for (let i = 0; i < SPARKS; i++) {
    if (sparkLife[i] <= 0) { sparkCol.set([0, 0, 0], i * 3); continue; }
    sparkLife[i] -= dt;
    sparkPos[i * 3] += sparkVel[i].x * dt;
    sparkPos[i * 3 + 1] += sparkVel[i].y * dt;
    sparkPos[i * 3 + 2] += sparkVel[i].z * dt;
    const l = Math.max(0, sparkLife[i]) * 4;
    sparkCol.set([3 * l, 1.6 * l, 0.5 * l], i * 3);
  }
  sparkGeo.attributes.position.needsUpdate = true;
  sparkGeo.attributes.color.needsUpdate = true;
}

const camFwd = new THREE.Vector3();
function updateStreaks(speed, boosting) {
  camera.getWorldDirection(camFwd);
  const cp = camera.position;
  const strength = clamp((speed - 140) / 260, 0, 1) * (boosting ? 1.4 : 1);
  streakMat.opacity = strength * 0.55;
  const len = 1.5 + speed * 0.03 + (boosting ? 5 : 0);
  const tmp = new THREE.Vector3();
  for (let i = 0; i < STREAKS; i++) {
    const p = streakPts[i];
    tmp.copy(p).sub(cp);
    const ahead = tmp.dot(camFwd);
    if (ahead < -5 || tmp.lengthSq() > 300 * 300) {
      // Respawn ahead of the camera, outside a small clear cylinder around the view axis.
      const a = Math.random() * Math.PI * 2;
      const rad = 10 + Math.random() * 70;
      const up = camera.up;
      const right = tmp.crossVectors(camFwd, up).normalize();
      const up2 = new THREE.Vector3().crossVectors(right, camFwd);
      p.copy(cp).addScaledVector(camFwd, 40 + Math.random() * 220)
        .addScaledVector(right, Math.cos(a) * rad).addScaledVector(up2, Math.sin(a) * rad);
    }
    streakPos[i * 6] = p.x; streakPos[i * 6 + 1] = p.y; streakPos[i * 6 + 2] = p.z;
    streakPos[i * 6 + 3] = p.x - camFwd.x * len;
    streakPos[i * 6 + 4] = p.y - camFwd.y * len;
    streakPos[i * 6 + 5] = p.z - camFwd.z * len;
  }
  streakGeo.attributes.position.needsUpdate = true;
}

// ---------------------------------------------------------------- placing ships
const m4 = new THREE.Matrix4();
const qBase = new THREE.Quaternion();
const qLocal = new THREE.Quaternion();
const eul = new THREE.Euler(0, 0, 0, 'YXZ');
const left = new THREE.Vector3();

function placeShip(r, time, dt) {
  track.sample(r.d, F);
  const bob = Math.sin(time * 3.1 + r.i * 1.7) * 0.09;
  r.pos.copy(F.p).addScaledVector(F.s, r.x).addScaledVector(F.u, PHYS.hover + bob);
  left.crossVectors(F.u, F.t);
  m4.makeBasis(left, F.u, F.t);
  qBase.setFromRotationMatrix(m4);
  const yaw = -Math.atan2(r.vx, Math.max(r.speed, 30)) * 0.9;
  const roll = r.steerVis * 0.42 + r.vx * 0.004;
  eul.set(-r.throttleVis * 0.03 + (r.boosting ? -0.04 : 0), yaw, roll);
  qLocal.setFromEuler(eul);
  r.ship.group.position.copy(r.pos);
  r.ship.group.quaternion.copy(qBase).multiply(qLocal);
  r.ship.setThrust(r.throttleVis, r.boosting ? 1 : 0, dt);
  // Trail from between the engines
  const tail = r.pos.clone().addScaledVector(F.t, -3.4).addScaledVector(F.u, 0.05);
  r.trail.push(tail, F.s, 0.35 + Math.min(1, r.speed / PHYS.max) * 0.5 + (r.boosting ? 0.6 : 0));

  if (r.scraping && r.speed > 40) {
    const wallP = F.p.clone().addScaledVector(F.s, Math.sign(r.x) * HALF_WIDTH).addScaledVector(F.u, PHYS.hover);
    const dir = F.t.clone().multiplyScalar(r.speed * 0.5);
    emitSparks(wallP, dir, F.s.clone().multiplyScalar(-Math.sign(r.x)), r.isPlayer ? 4 : 2);
  }
}

// ---------------------------------------------------------------- race state
let state = 'title';
let raceTime = 0;
let countdown = 0;
let lastCount = 0;
let totalLaps = settings.laps;
let finishOrder = [];
let resultsTimer = 0;
let camMode = 0;
let shake = 0;
let launchWindow = 0;
let lastSection = -1;
let demoTime = 0;
const debug = { autopilot: false }; // console: __spaceracer.debug.autopilot = true

function gridSlot(slot) {
  const row = Math.floor(slot / 2);
  const col = slot % 2;
  return { d: -10 - row * 16 - col * 6, x: col ? 7 : -7 };
}

function resetRacers(demo) {
  const [lo, hi] = DIFF[settings.difficulty];
  const order = racers.slice(1).sort(() => rng() - 0.5);
  order.push(player); // player starts at the back of the grid
  order.forEach((r, slot) => {
    const g = gridSlot(slot);
    Object.assign(r, {
      d: g.d, x: g.x, vx: 0, speed: 0, energy: 0.5, padT: 0, padCd: 0, boosting: false, scraping: false,
      steerVis: 0, throttleVis: 0, lapsDone: -1, lapStart: 0, lapTimes: [], finished: false, finishTime: 0,
      aiBoostT: 0, topMul: 1,
    });
    r.skill = r.isPlayer ? 0.97 : lo + ((slot + rng()) / racers.length) * (hi - lo);
    r.lane = (rng() - 0.5) * 8;
    r.padSeek = rng() < (settings.difficulty === 'hard' ? 0.8 : 0.5);
    if (demo) {
      r.d = rng() * L;
      r.speed = 220;
      r.skill = 0.9 + rng() * 0.1;
    }
    track.sample(r.d, F);
    r.trail.reset(F.p.clone().addScaledVector(F.s, r.x).addScaledVector(F.u, PHYS.hover));
  });
  finishOrder = [];
}

function startRace() {
  audio.init();
  audio.startMusic();
  audio.setIntensity(0.3);
  totalLaps = settings.laps;
  resetRacers(false);
  raceTime = 0;
  countdown = 3.6;
  lastCount = 4;
  launchWindow = 0;
  lastSection = -1;
  state = 'countdown';
  camMode = camMode === 2 ? 2 : 0;
  hideOverlays();
  document.body.classList.add('racing');
  $('controls-hint').classList.remove('hide');
  $('lap-total').textContent = totalLaps;
  $('lap-list').innerHTML = '';
  $('t-best').textContent = settings.best[totalLaps]?.lap ? fmt(settings.best[totalLaps].lap) : '--';
  setTimeout(() => $('controls-hint').classList.add('hide'), 9000);
}

function toTitle() {
  state = 'title';
  hideOverlays();
  $('title-card').classList.add('visible');
  document.body.classList.remove('racing', 'boosting');
  audio.engineOff();
  audio.setIntensity(0);
  resetRacers(true);
  demoTime = 0;
  refreshBestLine();
}

function pause(on) {
  if (on && (state === 'race' || state === 'countdown')) {
    pausedFrom = state;
    state = 'paused';
    $('pause').classList.add('visible');
    audio.engineOff();
    audio.suspend();
  } else if (!on && state === 'paused') {
    state = pausedFrom;
    $('pause').classList.remove('visible');
    audio.resume();
  }
}
let pausedFrom = 'race';

function hideOverlays() {
  for (const el of document.querySelectorAll('.overlay')) el.classList.remove('visible');
}

function onPlayerPad() {
  audio.boost();
  shake = Math.max(shake, 0.5);
  flashBoost();
}
let flashTimer = 0;
function flashBoost() {
  $('flash').classList.add('boost');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => $('flash').classList.remove('boost'), 180);
}

function checkLaps(r) {
  const laps = Math.floor(r.d / L);
  if (laps <= r.lapsDone) return;
  r.lapsDone = laps;
  if (laps >= 1) {
    const t = raceTime - r.lapStart;
    r.lapTimes.push(t);
    r.lapStart = raceTime;
    if (r.isPlayer) onPlayerLap(t);
  } else {
    r.lapStart = raceTime;
  }
  if (laps >= totalLaps && !r.finished) {
    r.finished = true;
    r.finishTime = raceTime - (r.d - totalLaps * L) / Math.max(r.speed, 1);
    finishOrder.push(r);
    if (r.isPlayer) onPlayerFinish();
  }
}

function onPlayerLap(t) {
  const best = Math.min(...player.lapTimes);
  const li = document.createElement('li');
  li.textContent = `L${player.lapTimes.length}  ${fmt(t)}`;
  $('lap-list').appendChild(li);
  for (const [i, el] of [...$('lap-list').children].entries()) el.classList.toggle('best', player.lapTimes[i] === best);
  if (player.lapsDone < totalLaps) {
    const final = player.lapsDone === totalLaps - 1;
    audio.lap(final);
    showCenter(final ? 'FINAL LAP' : `LAP ${player.lapsDone + 1}`, 'small', 1600);
    if (final) audio.setIntensity(1);
  }
}

function onPlayerFinish() {
  state = 'finished';
  resultsTimer = 2.6;
  const place = finishOrder.indexOf(player) + 1;
  audio.finish(place === 1);
  showCenter(place === 1 ? 'WINNER' : 'FINISH', place === 1 ? 'go small' : 'small', 2400);
}

function showResults() {
  hideOverlays();
  document.body.classList.remove('racing', 'boosting');
  const rows = racers.map((r) => {
    if (r.finished) return { r, time: r.finishTime, est: false };
    const remaining = totalLaps * L - r.d;
    return { r, time: raceTime + remaining / Math.max(r.speed, 200), est: true };
  });
  rows.sort((a, b) => a.time - b.time);
  const place = rows.findIndex((x) => x.r.isPlayer) + 1;
  $('res-title').textContent = `${place}${suffix(place)} place`;
  $('res-eyebrow').textContent = place === 1 ? 'Orbital Grand Prix champion' : 'Race complete';
  const tb = $('res-table').querySelector('tbody');
  tb.innerHTML = '';
  for (const [i, { r, time, est }] of rows.entries()) {
    const tr = document.createElement('tr');
    if (r.isPlayer) tr.className = 'me';
    const bestLap = r.lapTimes.length ? fmt(Math.min(...r.lapTimes)) : '--';
    tr.innerHTML = `<td>${i + 1}</td><td><span class="sw" style="background:${r.color}"></span>${r.name}</td>` +
      `<td class="${est ? 'est' : ''}">${fmt(time)}${est ? ' *' : ''}</td><td>${bestLap}</td>`;
    tb.appendChild(tr);
  }
  // Records
  const rec = settings.best[totalLaps] || {};
  const notes = [];
  const myBestLap = Math.min(...player.lapTimes);
  if (!rec.race || player.finishTime < rec.race) { rec.race = player.finishTime; notes.push('New race record'); }
  if (!rec.lap || myBestLap < rec.lap) { rec.lap = myBestLap; notes.push('new lap record'); }
  settings.best[totalLaps] = rec;
  persist();
  $('res-note').textContent = notes.length
    ? `${notes.join(' and ')}!`
    : `Record: ${fmt(rec.race)} · best lap ${fmt(rec.lap)}`;
  if (rows.some((x) => x.est)) $('res-note').textContent += '   (* projected)';
  $('results').classList.add('visible');
  state = 'results';
}

// ---------------------------------------------------------------- HUD
const fmt = (t) => {
  if (!isFinite(t)) return '--';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;
};
const suffix = (n) => (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');

let centerTimer = 0;
function showCenter(text, cls = '', ms = 900) {
  const el = $('center-msg');
  el.className = '';
  void el.offsetWidth;
  el.textContent = text;
  el.className = `show ${cls}`;
  clearTimeout(centerTimer);
  centerTimer = setTimeout(() => el.classList.remove('show'), ms);
}
let toastTimer = 0;
function showToast(title, sub, color) {
  const el = $('toast');
  el.querySelector('b').textContent = title;
  el.querySelector('span').textContent = sub;
  el.style.setProperty('--tc', color);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function ranking() {
  return racers.slice().sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.d - a.d;
  });
}

const standingsEl = $('standings');
const standingItems = racers.map(() => {
  const li = document.createElement('li');
  li.innerHTML = '<i></i><span></span><em></em>';
  standingsEl.appendChild(li);
  return li;
});
let hudTick = 0;
function updateHud(dt) {
  const order = ranking();
  const place = order.indexOf(player) + 1;
  $('pos-num').textContent = place;
  $('pos-suf').textContent = suffix(place);
  $('lap-num').textContent = clamp(player.lapsDone + 1, 1, totalLaps);
  $('t-race').textContent = fmt(raceTime);
  $('t-lap').textContent = fmt(player.lapsDone >= 0 && !player.finished ? raceTime - player.lapStart : 0);
  const kmh = Math.round(player.speed * 3.6);
  $('speed-num').textContent = kmh;
  $('speed-arc').style.strokeDashoffset = 252 * (1 - clamp(player.speed / PHYS.boostMax, 0, 1));
  $('boost').querySelector('i').style.width = `${player.energy * 100}%`;
  document.body.classList.toggle('boosting', player.boosting);

  hudTick -= dt;
  if (hudTick <= 0) {
    hudTick = 0.2;
    order.forEach((r, i) => {
      const li = standingItems[i];
      li.style.setProperty('--c', r.color);
      li.className = r.isPlayer ? 'me' : '';
      li.children[0].textContent = i + 1;
      li.children[1].textContent = r.name;
      let gap = '';
      if (!r.isPlayer) {
        const g = (r.d - player.d) / Math.max(player.speed, 150);
        gap = r.finished ? 'FIN' : `${g > 0 ? '+' : '-'}${Math.abs(g).toFixed(1)}s`;
      }
      li.children[2].textContent = gap;
    });
  }
  drawMinimap();
}

// Minimap: the track seen from above (it lies roughly in the XZ plane around the planet).
const mm = $('minimap');
const mmx = mm.getContext('2d');
const mmBase = document.createElement('canvas');
mmBase.width = mmBase.height = 200;
const MM_SCALE = 90 / 1260;
const mmPt = (p) => [100 + p.x * MM_SCALE, 100 + p.z * MM_SCALE];
(function buildMinimap() {
  const g = mmBase.getContext('2d');
  const grad = g.createRadialGradient(92, 92, 4, 100, 100, EARTH_RADIUS * MM_SCALE);
  grad.addColorStop(0, '#3a7bd5');
  grad.addColorStop(1, '#0b2350');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(100, 100, EARTH_RADIUS * MM_SCALE, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 3;
  g.lineCap = 'round';
  const f = track.makeFrame();
  const steps = 400;
  for (let i = 0; i < steps; i++) {
    track.sample((i / steps) * L, f);
    const a = mmPt(f.p);
    const c = `rgb(${f.tint.map((v) => Math.round(Math.min(1, v) * 255)).join(',')})`;
    track.sample(((i + 1) / steps) * L, f);
    const b = mmPt(f.p);
    g.strokeStyle = c;
    g.beginPath();
    g.moveTo(a[0], a[1]);
    g.lineTo(b[0], b[1]);
    g.stroke();
  }
  track.sample(0, f);
  const s = mmPt(f.p);
  g.fillStyle = '#fff';
  g.fillRect(s[0] - 4, s[1] - 1.5, 8, 3);
})();
function drawMinimap() {
  mmx.clearRect(0, 0, 200, 200);
  mmx.drawImage(mmBase, 0, 0);
  const f = F2;
  for (const r of racers) {
    track.sample(r.d, f);
    const [x, y] = mmPt(f.p);
    mmx.fillStyle = r.color;
    mmx.beginPath();
    mmx.arc(x, y, r.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    mmx.fill();
    if (r.isPlayer) {
      mmx.strokeStyle = '#fff';
      mmx.lineWidth = 1.5;
      mmx.stroke();
    }
  }
}

// ---------------------------------------------------------------- cameras
const CF = track.makeFrame();
const LF = track.makeFrame();
const look = new THREE.Vector3();
const camPos = new THREE.Vector3();
const camUp = new THREE.Vector3(0, 1, 0);
let camX = 0;
let lift = 0;
const earthDir = new THREE.Vector3();
let fov = 68;

function chaseCamera(r, dt, far) {
  camX += (r.x * 0.8 - camX) * damp(6, dt);
  const back = far ? 26 : 10.5 + r.speed * 0.011;
  const h = far ? 8.5 : 3.8;
  track.sample(r.d - back, CF);
  camPos.copy(CF.p).addScaledVector(CF.s, camX).addScaledVector(CF.u, h);
  track.sample(r.d + (far ? 30 : 22), LF);
  // Tilt the view toward the planet when it is overhead (Inversion) so it stays in frame.
  // 0 with the planet straight below, 0.5 when it is beside the road, 1 when overhead.
  earthDir.copy(CF.p).normalize();
  const away = (1 - CF.u.dot(earthDir)) / 2;
  earthDir.negate().addScaledVector(CF.t, -earthDir.dot(CF.t)).normalize(); // toward Earth, across the view
  lift += (away - lift) * damp(2, dt);
  look.copy(LF.p).addScaledVector(LF.s, r.x * 0.7).addScaledVector(LF.u, far ? 2.5 : 1.7)
    .addScaledVector(earthDir, lift * 8);
  camUp.copy(CF.u);
}

function cockpitCamera(r) {
  track.sample(r.d, CF);
  camPos.copy(r.pos).addScaledVector(CF.u, 0.95).addScaledVector(CF.t, 1.6);
  track.sample(r.d + 50, LF);
  look.copy(LF.p).addScaledVector(LF.s, r.x).addScaledVector(LF.u, 1.4);
  camUp.copy(CF.u).applyAxisAngle(CF.t, r.steerVis * 0.12);
}

// Title screen / demo shots.
let shot = 0;
let shotT = 0;
const shotAnchor = new THREE.Vector3();
let shotSide = 1;
let shotAnchorD = 0;
function demoCamera(dt) {
  shotT += dt;
  const lead = ranking()[0];
  const focus = racers[(shot * 2 + 1) % racers.length];
  if (shotT > 8) { shotT = 0; shot++; shotSide = -shotSide; }
  const kind = shot % 3;
  if (kind === 0) {
    // Low chase on one racer, slightly off to the side.
    track.sample(focus.d - 16, CF);
    camPos.copy(CF.p).addScaledVector(CF.s, focus.x + shotSide * 6).addScaledVector(CF.u, 4.5);
    look.copy(focus.pos).addScaledVector(CF.t, 12);
    camUp.copy(CF.u);
  } else if (kind === 1) {
    // Fixed trackside fly-by
    if (shotT < dt * 1.5) {
      shotAnchorD = lead.d + 260;
      track.sample(shotAnchorD, CF);
      shotAnchor.copy(CF.p).addScaledVector(CF.s, shotSide * 30).addScaledVector(CF.u, 7);
      camUp.copy(CF.u);
    }
    track.sample(lead.d, CF);
    camPos.copy(shotAnchor);
    look.copy(lead.pos);
    camUp.lerp(CF.u, damp(2, dt));
    if (track.wrap(lead.d - shotAnchorD) > 80) shotT = 8; // cut once the pack has gone by
  } else {
    // High, wide: the pack against the planet
    track.sample(lead.d - 70, CF);
    camPos.copy(CF.p).addScaledVector(CF.s, -110 * shotSide).addScaledVector(CF.u, 55);
    look.copy(lead.pos).addScaledVector(CF.u, -20);
    camUp.copy(CF.u);
  }
}

let orbitA = 0;
function resultsCamera(dt) {
  orbitA += dt * 0.25;
  track.sample(player.d, CF);
  camPos.copy(player.pos)
    .addScaledVector(CF.t, Math.cos(orbitA) * 15)
    .addScaledVector(CF.s, Math.sin(orbitA) * 15)
    .addScaledVector(CF.u, 4.5);
  look.copy(player.pos);
  camUp.copy(CF.u);
}

function applyCamera(dt, speed, boosting) {
  camera.position.copy(camPos);
  if (shake > 0) {
    const s = shake * 0.35;
    camera.position.x += (Math.random() - 0.5) * s;
    camera.position.y += (Math.random() - 0.5) * s;
    camera.position.z += (Math.random() - 0.5) * s;
    shake = Math.max(0, shake - dt * 2.2);
  }
  camera.up.copy(camUp);
  camera.lookAt(look);
  const target = 66 + clamp(speed / PHYS.max, 0, 1.5) * 12 + (boosting ? 8 : 0);
  fov += (target - fov) * damp(3, dt);
  camera.fov = fov;
  camera.updateProjectionMatrix();
}

// ---------------------------------------------------------------- main loop
const clock = new THREE.Clock();
let time = 0;

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 1 / 20);
  if (state === 'paused') {
    composer.render();
    return;
  }
  time += dt;
  readInput(dt);

  if (state === 'title') {
    demoTime += dt;
    raceTime += dt;
    for (const r of racers) stepRacer(r, aiControl(r, dt, true), dt);
    collide();
  } else if (state === 'countdown') {
    countdown -= dt;
    const n = Math.ceil(countdown);
    if (n !== lastCount && n <= 3 && n >= 1) {
      showCenter(String(n), '', 800);
      audio.beep(false);
    }
    lastCount = n;
    // Revving: holding thrust in the last moment before green gives a launch boost.
    if (ctl.throttle > 0 && countdown < 0.45) launchWindow += dt;
    else if (ctl.throttle > 0 && countdown >= 0.45) launchWindow = -1;
    audio.setEngine(ctl.throttle * 0.25, ctl.throttle, 0);
    for (const r of racers) { r.throttleVis += ((r.isPlayer ? ctl.throttle : 1) - r.throttleVis) * damp(5, dt); }
    if (countdown <= 0) {
      state = 'race';
      raceTime = 0;
      showCenter('GO', 'go', 900);
      audio.beep(true);
      audio.setIntensity(0.75);
      if (launchWindow > 0) {
        player.speed = 150;
        player.padT = 0.9;
        onPlayerPad();
        showToast('Perfect launch', 'Boost', '#6dff9e');
      }
      for (const r of racers) if (!r.isPlayer) r.speed = 40 + Math.random() * 60;
    }
  } else if (state === 'race' || state === 'finished' || state === 'results') {
    raceTime += dt;
    for (const r of racers) {
      if (r.isPlayer && state === 'race' && !debug.autopilot) stepRacer(r, ctl, dt);
      else stepRacer(r, aiControl(r, dt, false), dt);
      if (state !== 'results') checkLaps(r);
    }
    collide();
    if (player.wallHit > 25) { audio.bump(Math.min(1, player.wallHit / 60)); shake = Math.max(shake, 0.4); }
    audio.setScrape(player.scraping && player.speed > 40 ? Math.min(1, player.speed / 200) : 0);
    if (state !== 'results') audio.setEngine(player.speed / PHYS.boostMax, player.isPlayer && state === 'race' ? ctl.throttle : 1, player.boosting ? 1 : 0);
    else audio.engineOff();

    // Section toasts
    const u = track.lapFraction(player.d);
    const si = SECTIONS.findIndex((s) => u >= s.start && u < s.start + 0.02);
    if (si >= 0 && si !== lastSection && player.d > 0 && state === 'race') {
      lastSection = si;
      showToast(SECTIONS[si].name, SECTIONS[si].sub, SECTIONS[si].color);
    }
    if (si < 0 && u > 0.9) lastSection = -1;

    if (state === 'finished') {
      resultsTimer -= dt;
      if (resultsTimer <= 0) showResults();
    }
  }

  for (const r of racers) placeShip(r, time, dt);
  player.ship.group.visible = !(camMode === 2 && (state === 'race' || state === 'countdown'));

  // Camera
  let camSpeed = player.speed;
  let camBoost = player.boosting;
  if (state === 'title') {
    demoCamera(dt);
    camSpeed = 200;
    camBoost = false;
  } else if (state === 'results') {
    resultsCamera(dt);
  } else if (camMode === 2) {
    cockpitCamera(player);
  } else {
    chaseCamera(player, dt, camMode === 1);
  }
  applyCamera(dt, camSpeed, camBoost);

  track.update(time);
  space.update(dt, time, camera.position, pixelRatio);
  scenery.update(dt, time);
  updateStreaks(state === 'title' ? 0 : player.speed, player.boosting);
  updateSparks(dt);
  if (state === 'race' || state === 'countdown' || state === 'finished') updateHud(dt);

  composer.render();
}

// ---------------------------------------------------------------- UI wiring
function refreshBestLine() {
  const rec = settings.best[settings.laps];
  $('best-line').textContent = rec?.race
    ? `Best ${settings.laps === 1 ? 'sprint' : `${settings.laps}-lap race`}: ${fmt(rec.race)} · best lap ${fmt(rec.lap)}`
    : '';
}

for (const seg of document.querySelectorAll('.seg')) {
  const key = seg.dataset.option;
  for (const b of seg.querySelectorAll('button')) {
    const val = key === 'laps' ? Number(b.dataset.value) : b.dataset.value;
    b.classList.toggle('on', settings[key] === val);
    b.addEventListener('click', () => {
      settings[key] = val;
      for (const o of seg.querySelectorAll('button')) o.classList.toggle('on', o === b);
      persist();
      refreshBestLine();
      audio.init();
      audio.startMusic();
    });
  }
}
for (const input of document.querySelectorAll('[data-setting]')) {
  const key = input.dataset.setting;
  input.value = settings[key];
  input.addEventListener('input', () => {
    const v = Number(input.value);
    settings[key] = v;
    if (key === 'volume') audio.setVolume(v);
    if (key === 'music') audio.setMusicVolume(v);
    if (key === 'bloom') bloom.strength = v;
    persist();
  });
}
$('start-btn').addEventListener('click', startRace);
$('resume-btn').addEventListener('click', () => pause(false));
$('restart-btn').addEventListener('click', () => { pause(false); startRace(); });
$('quit-btn').addEventListener('click', () => { pause(false); toTitle(); });
$('res-again').addEventListener('click', startRace);
$('res-title-btn').addEventListener('click', toTitle);
// Any first click on the title starts the soundtrack (browsers need a gesture for audio).
$('title-card').addEventListener('pointerdown', () => { audio.init(); audio.startMusic(); }, { once: true });

window.addEventListener('resize', () => {
  pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
});

window.__spaceracer = { racers, track, settings, get state() { return state; }, camera, startRace, debug };

toTitle();
frame();
