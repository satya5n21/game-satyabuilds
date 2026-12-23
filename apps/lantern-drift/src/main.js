import {
  ACESFilmicToneMapping,
  DirectionalLight,
  FogExp2,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import { DEFAULT_SETTINGS, LANTERN_COUNT, REACHES } from './config.js';
import { FOG_COLOR, FOG_DENSITY, MAX_LIGHTS, MOON_DIR, createField } from './lights.js';
import { LAKE_Z } from './river.js';
import { Sky } from './sky.js';
import { World } from './world.js';
import { Water } from './water.js';
import { Boat } from './boat.js';
import { Lanterns } from './lanterns.js';
import { AudioEngine } from './audio.js';
import { Post } from './post.js';
import { UI } from './ui.js';

// ---- persistence -----------------------------------------------------------

const STORE_KEY = 'lanterndrift.v1';
function loadSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    return { ...DEFAULT_SETTINGS, ...(raw.settings || {}) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}
const settings = loadSettings();
function persist() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ settings }));
  } catch {
    /* storage may be unavailable; the game still works */
  }
}

// ---- renderer & scene ------------------------------------------------------

const canvas = document.getElementById('scene');
const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
renderer.outputColorSpace = SRGBColorSpace;

const scene = new Scene();
scene.fog = new FogExp2(FOG_COLOR, FOG_DENSITY);
const camera = new PerspectiveCamera(60, 1, 0.1, 1500);

const field = createField();
const sky = new Sky(field);
scene.add(sky.mesh);

const moon = new DirectionalLight(0x7b95d8, 0.9);
moon.position.copy(MOON_DIR).multiplyScalar(100);
scene.add(moon);
scene.add(new HemisphereLight(0x23324f, 0x07090c, 0.9));

const world = new World(field);
scene.add(world.group);
const water = new Water(field, world.shore);
scene.add(water.mesh);
const boat = new Boat();
scene.add(boat.group);
const lanterns = new Lanterns(scene);
lanterns.onRise = () => audio.chime();
const post = new Post(renderer, scene, camera);

let pixelRatio = 1;
function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(w, h, false);
  post.setSize(w, h, pixelRatio);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---- game state ------------------------------------------------------------

const audio = new AudioEngine(settings);
const ui = new UI(settings, (key, value) => {
  settings[key] = value;
  audio.applySettings();
  persist();
});

let mode = 'title'; // title | play | paused
let time = 0;
let reachIndex = -1;
let ended = false;
let sawHint = false;
let rowTime = 0;
const keys = new Set();

// ---- input -----------------------------------------------------------------

const KEY_ALIASES = {
  KeyW: 'row',
  ArrowUp: 'row',
  KeyS: 'back',
  ArrowDown: 'back',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
};

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const alias = KEY_ALIASES[e.code];
  if (alias) {
    keys.add(alias);
    e.preventDefault();
  }
  if (mode === 'title') return;
  if (e.code === 'Escape' || e.code === 'KeyP') setPaused(mode !== 'paused');
  else if (e.code === 'KeyM') ui.toast(audio.toggleMute() ? 'Sound off' : 'Sound on', 1500);
  else if (e.code === 'KeyH') ui.toggleUserHide();
  else if ((e.code === 'KeyE' || e.code === 'Enter' || e.code === 'Space') && mode === 'play') {
    tryLight();
    e.preventDefault();
  }
});
window.addEventListener('keyup', (e) => {
  const alias = KEY_ALIASES[e.code];
  if (alias) keys.delete(alias);
});
window.addEventListener('blur', () => {
  keys.clear();
  if (mode === 'play') setPaused(true);
});

// Drag to look around; the camera eases back behind the boat when you let go.
let dragging = false;
let lookYaw = 0;
let lookPitch = 0;
let lastPointer = null;
canvas.addEventListener('pointerdown', (e) => {
  if (mode !== 'play') return;
  dragging = true;
  lastPointer = { x: e.clientX, y: e.clientY };
  canvas.classList.add('dragging');
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  lookYaw -= (e.clientX - lastPointer.x) * 0.006;
  lookPitch += (e.clientY - lastPointer.y) * 0.004;
  lookYaw = Math.max(-2.4, Math.min(2.4, lookYaw));
  lookPitch = Math.max(-0.35, Math.min(0.6, lookPitch));
  lastPointer = { x: e.clientX, y: e.clientY };
});
const endDrag = () => {
  dragging = false;
  canvas.classList.remove('dragging');
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

ui.el.resume.addEventListener('click', () => setPaused(false));
ui.el.endStay.addEventListener('click', () => ui.hideEnd());
ui.el.endAgain.addEventListener('click', () => window.location.reload());

function setPaused(v) {
  if (mode === 'title') return;
  mode = v ? 'paused' : 'play';
  ui.showPause(v);
  if (v) audio.suspend();
  else audio.resume();
}

// ---- gameplay --------------------------------------------------------------

function tryLight() {
  const target = lanterns.nearestUnlit(boat.x, boat.z, 4.6);
  if (!target) return;
  target.light();
  audio.ignite();
  audio.bell();
  const n = lanterns.litCount;
  ui.counter(n, LANTERN_COUNT);
  if (n === 1) ui.toast('It drifts on ahead of you. Follow its light down the river.', 6000);
  else if (n === LANTERN_COUNT) ui.toast('Every lantern is lit. Row on to the lake.', 6000);
}

const tmpLamp = new Vector3();
function updateLights() {
  const lights = field.uLights.value;
  boat.lampWorld(tmpLamp);
  lights[0].set(tmpLamp.x, tmpLamp.y, tmpLamp.z, 1.1 * boat.lampFlicker);
  let n = 1;
  for (const l of world.bridgeLights) lights[n++].copy(l);
  n = lanterns.writeLights(lights, n);
  field.uLightCount.value = Math.min(n, MAX_LIGHTS);
}

const boatEvents = {
  catch(x1, z1, x2, z2) {
    water.addRipple(x1, z1, time, 1);
    water.addRipple(x2, z2, time, 1);
    audio.splash(1, -0.3);
    audio.splash(0.8, 0.3);
    if (Math.random() < 0.45) audio.creak();
  },
  finish(x1, z1, x2, z2) {
    water.addRipple(x1, z1, time, 0.6);
    water.addRipple(x2, z2, time, 0.6);
    audio.splash(0.5, 0, false);
  },
  bump(strength) {
    audio.bump(strength);
    water.addRipple(boat.x, boat.z, time, 1);
  },
};

let wakeTimer = 0;
function updateGame(dt) {
  const steer = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0);
  boat.update(dt, time, { row: keys.has('row'), back: keys.has('back'), steer }, boatEvents);

  wakeTimer -= dt;
  if (wakeTimer <= 0 && boat.speed > 0.6) {
    water.addRipple(boat.x - boat.forward.x * 1.8, boat.z - boat.forward.z * 1.8, time, Math.min(0.8, boat.speed * 0.2));
    wakeTimer = 0.5;
  }
  if (keys.has('row') || keys.has('back') || keys.has('left') || keys.has('right')) rowTime += dt;
  if (!sawHint && rowTime > 12) {
    sawHint = true;
    ui.fadeControlsHint();
  }

  const near = lanterns.nearestUnlit(boat.x, boat.z, 4.6);
  ui.prompt(near ? 'Light the lantern' : null);

  const lit = lanterns.litCount;
  ui.distance(Math.max(0, Math.round(boat.z - LAKE_Z)));

  // Name each stretch of the river as you enter it.
  const next = REACHES[reachIndex + 1];
  if (next && boat.z <= next.z) {
    reachIndex++;
    ui.reachTitle(next.name, next.sub);
  }

  if (!ended && boat.z < LAKE_Z - 40) {
    ended = true;
    setTimeout(() => {
      const skyCount = lanterns.list.filter((l) => l.state !== 'idle').length;
      ui.showEnd(
        lit === LANTERN_COUNT ? 'The lake is full of light' : 'The lake',
        skyCount === 0
          ? 'You rowed the whole river without lighting a single lantern. Row again and see what the dark was hiding.'
          : `${skyCount} of ${LANTERN_COUNT} lanterns are drifting up into the stars.`,
      );
    }, 3500);
  }
}

// ---- camera ----------------------------------------------------------------

const camPos = new Vector3();
const camTarget = new Vector3();
const camLook = new Vector3();
let camAngle = boat.psi + Math.PI * 0.75;
let camReady = false;
function updateCamera(dt) {
  const title = mode === 'title';
  if (title) {
    camAngle += dt * 0.07;
  } else {
    if (!dragging) {
      lookYaw += (0 - lookYaw) * (1 - Math.exp(-dt * 0.8));
      lookPitch += (0 - lookPitch) * (1 - Math.exp(-dt * 0.8));
    }
    // Follow the boat's heading with a lag, taking the shortest way round.
    let diff = boat.psi - camAngle;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    camAngle += diff * (1 - Math.exp(-dt * 1.8));
  }

  const a = camAngle + (title ? 0 : lookYaw);
  const fx = Math.sin(a);
  const fz = -Math.cos(a);
  const back = title ? 6.5 : 7.4 + Math.min(boat.speed, 4) * 0.35;
  const height = title ? 2.4 : Math.max(1.3, 3.2 + lookPitch * 6);
  camTarget.set(boat.x - fx * back, height, boat.z - fz * back);
  if (camReady) camPos.lerp(camTarget, 1 - Math.exp(-dt * 6));
  else camPos.copy(camTarget);
  camReady = true;
  camera.position.copy(camPos);
  if (title) camLook.set(boat.x, 1.0, boat.z);
  else camLook.set(boat.x + fx * 6, 0.9, boat.z + fz * 6);
  camera.lookAt(camLook);
}

// ---- start -----------------------------------------------------------------

function start() {
  audio.start();
  mode = 'play';
  ui.showTitle(false);
  ui.showHUD(true);
  ui.counter(0, LANTERN_COUNT);
}

// ---- main loop -------------------------------------------------------------

function tick(dt) {
  time += dt;
  field.uTime.value = time;

  if (mode === 'play') updateGame(dt);
  else if (mode === 'title') boat.sync(time);

  lanterns.update(mode === 'paused' ? 0 : dt, time, boat);
  updateLights();
  updateCamera(mode === 'paused' ? 0 : dt);
  sky.follow(camera);
  world.update(time, pixelRatio);
}

let last = performance.now();
const probe = new Uint8Array(4);
let last0 = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const t0 = performance.now();
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  tick(dt);
  audio.update(dt, boat.speed, mode !== 'play');
  post.u.uTime.value = time;
  post.render(dt);

  if (import.meta.env.DEV) {
    const gl = renderer.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, probe);
    window.__ldPerf = { cpuAndGpuMs: performance.now() - t0, rafGapMs: now - last0 };
    last0 = now;
  }
}

// Fade in from darkness once everything is built.
post.u.uFade.value = 1;
let fadeIn = 1;
const fadeTimer = setInterval(() => {
  fadeIn = Math.max(0, fadeIn - 0.04);
  post.u.uFade.value = fadeIn;
  if (fadeIn <= 0) clearInterval(fadeTimer);
}, 40);

requestAnimationFrame((now) => {
  last = now;
  requestAnimationFrame(frame);
});
ui.enableStart(start);

if (import.meta.env.DEV) {
  window.__ld = {
    // Steps the simulation without rendering; the preview pane throttles animation frames.
    advance(seconds) {
      for (let i = 0; i < seconds * 30; i++) tick(1 / 30);
    },
    keys,
    boat, lanterns, water, world, field, camera, settings, post, scene, renderer, tryLight, get mode() { return mode; } };
}
