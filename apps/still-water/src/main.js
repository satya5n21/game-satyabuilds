import {
  ACESFilmicToneMapping,
  Color,
  FogExp2,
  HemisphereLight,
  Mesh,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import { WATER, ZONES, PRESETS, DEFAULT_SETTINGS, DUCKS } from './config.js';
import { buildLevel } from './level.js';
import { buildLightMap } from './lightmap.js';
import { buildShellGeometry, buildWaterGeometry } from './worldmesh.js';
import { env, makeShellMaterial } from './materials.js';
import { makeTileTextures } from './textures.js';
import { makeEnvironment } from './environment.js';
import { Water } from './water.js';
import { Props } from './props.js';
import { Ducks } from './ducks.js';
import { Player, current } from './player.js';
import { AudioEngine } from './audio.js';
import { Post } from './post.js';
import { UI } from './ui.js';

// ---- persistence -----------------------------------------------------------

const STORE_KEY = 'stillwater.v1';
function loadStore() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    return {
      settings: { ...DEFAULT_SETTINGS, ...(raw.settings || {}) },
      ducks: Array.isArray(raw.ducks) ? raw.ducks : [],
      hints: raw.hints || {},
    };
  } catch {
    return { settings: { ...DEFAULT_SETTINGS }, ducks: [], hints: {} };
  }
}
const store = loadStore();
const settings = store.settings;
const found = new Set(store.ducks);
function persist() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ settings, ducks: [...found], hints: store.hints }));
  } catch {
    /* storage may be unavailable (private mode); the game still works */
  }
}

// ---- renderer & scene ------------------------------------------------------

const canvas = document.getElementById('scene');
const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = ACESFilmicToneMapping;
renderer.outputColorSpace = SRGBColorSpace;

const scene = new Scene();
const fogBase = new Color();
const fogUnder = new Color();
scene.fog = new FogExp2(0xf0d0b0, 0.015);
scene.background = scene.fog.color;

const camera = new PerspectiveCamera(settings.fov, window.innerWidth / window.innerHeight, 0.05, 220);
camera.rotation.order = 'YXZ';

scene.environment = makeEnvironment(renderer);
const hemi = new HemisphereLight(0xffffff, 0x88aaaa, 1);
scene.add(hemi);

const L = buildLevel();
env.uWorldMap.value = buildLightMap(L);
env.uMapSize.value.set(L.grid.W, L.grid.H);

const shell = new Mesh(buildShellGeometry(L.grid), makeShellMaterial(makeTileTextures(renderer.capabilities.getMaxAnisotropy())));
scene.add(shell);
const water = new Water(buildWaterGeometry(L.grid), settings.quality);
scene.add(water.mesh);
const props = new Props(scene, L);
const ducks = new Ducks(scene, L.ducks, found);
const player = new Player(L.grid, props.colliders);
player.headBob = settings.headBob;
const audio = new AudioEngine();
const post = new Post(renderer, scene, camera);
const ui = new UI(settings, onSetting);
ui.duckCount(ducks.foundCount, DUCKS.length, false);

let preset = PRESETS[settings.light];
function applyPreset(name) {
  preset = PRESETS[name] || PRESETS.golden;
  const p = preset;
  env.uLampColor.value.setRGB(...p.lamp);
  env.uSkyColor.value.setRGB(...p.sky);
  env.uCausticColor.value.setRGB(...p.caustic);
  env.uStripe.value.setRGB(...p.stripe);
  env.uWaterTint.value.setRGB(...p.waterTint);
  env.uShallow.value.setRGB(...p.shallow);
  env.uDeep.value.setRGB(...p.deep);
  env.uReflTint.value.setRGB(...p.reflTint);
  env.uGlow.value.setRGB(...p.glow);
  env.uPoolLight.value.setRGB(...p.poolLight);
  env.uNight.value = p.night;
  hemi.color.setRGB(...p.hemiSky);
  hemi.groundColor.setRGB(...p.hemiGround);
  hemi.intensity = p.hemi;
  fogBase.setRGB(...p.fog);
  fogUnder.setRGB(p.deep[0] * 0.55, p.deep[1] * 0.75, p.deep[2] * 0.8);
  renderer.toneMappingExposure = p.exposure;
  scene.environmentIntensity = p.envIntensity;
  props.applyPreset(p);
}
applyPreset(settings.light);
env.uCozy.value = settings.cozy ? 1 : 0;

function applyQuality() {
  const dpr = window.devicePixelRatio || 1;
  const pr = settings.quality === 'high' ? Math.min(dpr, 2) : settings.quality === 'balanced' ? Math.min(dpr, 1.25) : 1;
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  post.setSize(w, h, pr);
  water.setQuality(settings.quality);
  water.setSize(w * pr, h * pr);
  props.setPixelRatio(pr);
  post.bloom.strength = settings.quality === 'low' ? 0.26 : 0.32;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
applyQuality();
window.addEventListener('resize', applyQuality);

function onSetting(key, value) {
  settings[key] = value;
  if (key === 'light') applyPreset(value);
  if (key === 'cozy') {
    env.uCozy.value = value ? 1 : 0;
    audio.setCozy(value);
  }
  if (key === 'headBob') player.headBob = value;
  if (key === 'fov') {
    camera.fov = value;
    camera.updateProjectionMatrix();
  }
  if (key === 'quality') applyQuality();
  if (key === 'master' || key === 'ambience' || key === 'music') audio.setVolumes(settings);
  persist();
}

// ---- input -----------------------------------------------------------------

const keys = new Set();
const input = { forward: false, back: false, left: false, right: false, run: false, up: false, dive: false, jumpPressed: false };
let state = 'loading'; // loading | title | intro | play | paused
let time = 0;
let locked = false;
let dragLook = false;

function readInput() {
  input.forward = keys.has('KeyW') || keys.has('ArrowUp');
  input.back = keys.has('KeyS') || keys.has('ArrowDown');
  input.left = keys.has('KeyA') || keys.has('ArrowLeft');
  input.right = keys.has('KeyD') || keys.has('ArrowRight');
  input.run = keys.has('ShiftLeft') || keys.has('ShiftRight');
  input.up = keys.has('Space');
  input.dive = keys.has('KeyC');
}

window.addEventListener('keydown', (e) => {
  if (state !== 'play') return;
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Space') input.jumpPressed = true;
  if (e.code === 'KeyF') {
    if (!player.toggleFloat(time) && player.mode === 'walk') ui.toast('The water is too shallow to float here.', 2500);
  }
  if (e.code === 'KeyE') interact();
  if (e.code === 'KeyH') ui.toggleUserHide();
  if (e.code === 'Escape' && dragLook) setPaused(true);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => {
  keys.clear();
  if (state === 'play' && dragLook) setPaused(true);
});

document.addEventListener('mousemove', (e) => {
  if (state !== 'play') return;
  if (locked || (dragLook && e.buttons & 1)) player.look(e.movementX, e.movementY, settings.sensitivity, settings.invertY, time);
});

function requestLock() {
  try {
    const r = canvas.requestPointerLock();
    if (r && typeof r.catch === 'function') {
      r.catch(() => {
        dragLook = true;
        if (state === 'paused') setPaused(false);
      });
    }
  } catch {
    dragLook = true;
  }
}

document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  if (locked) {
    dragLook = false;
    if (state === 'paused') setPaused(false);
  } else if (state === 'play') setPaused(true);
});

// Clicking the view (re)captures the mouse; if the browser refuses, drag-to-look keeps working.
canvas.addEventListener('click', () => {
  if (state === 'play' && !locked) requestLock();
});

function setPaused(p) {
  if (p && state === 'play') {
    state = 'paused';
    keys.clear();
    ui.prompt(null);
    ui.showPause(true, found);
    if (document.pointerLockElement) document.exitPointerLock();
  } else if (!p && state === 'paused') {
    state = 'play';
    ui.showPause(false, found);
    audio.resume();
  }
}

document.getElementById('resume-btn').addEventListener('click', () => {
  if (dragLook) setPaused(false);
  else requestLock();
  // If the browser refuses the lock (too soon after Esc), play on with drag-to-look.
  setTimeout(() => {
    if (state === 'paused' && !locked) {
      dragLook = true;
      setPaused(false);
      ui.toast('Click and drag to look around. Press Esc for the menu.', 4000);
    }
  }, 700);
});

// ---- hints -----------------------------------------------------------------

const hintQueue = [];
function hint(id, text, delay = 0, ms = 5500, cond = () => true) {
  if (store.hints[id]) return;
  store.hints[id] = true;
  persist();
  hintQueue.push({ at: time + delay, text, ms, cond });
}
function updateHints() {
  for (let k = hintQueue.length - 1; k >= 0; k--) {
    const h = hintQueue[k];
    if (time >= h.at) {
      hintQueue.splice(k, 1);
      if (h.cond()) ui.toast(h.text, h.ms);
    }
  }
}

player.on.mode = (mode) => {
  ui.dimHUD(mode === 'float' || mode === 'sit');
  if (mode === 'swim') hint('swim', 'WASD to swim  ·  Space to rise  ·  C to dive under', 0.5);
  if (mode === 'walk') hint('walk', 'WASD to wade  ·  Shift to walk briskly  ·  Space to hop', 0.5);
  if (mode === 'sit') hint('sit', 'Stay still for a while and let the room breathe. Move to stand up.', 0.5, 6000);
};

// ---- interactions ----------------------------------------------------------

const camDir = new Vector3();
const tmpV = new Vector3();
let target = null;

function findTarget() {
  if (player.mode === 'sit') return { kind: 'stand' };
  camera.getWorldDirection(camDir);
  let best = null;
  let bestScore = -Infinity;
  const consider = (obj, kind, point, maxDist, minDot) => {
    tmpV.subVectors(point, camera.position);
    const dist = tmpV.length();
    if (dist > maxDist) return;
    const dot = tmpV.normalize().dot(camDir);
    if (dot < minDot) return;
    const score = dot - dist * 0.04;
    if (score > bestScore) {
      bestScore = score;
      best = { kind, obj };
    }
  };
  for (const d of ducks.items) if (!d.found) consider(d, 'duck', d.center, 2.8, 0.9);
  if (player.mode === 'walk') for (const s of props.seats) consider(s, 'seat', s.center, 3.0, 0.7);
  if (props.portal) consider(props.portal, 'portal', props.portal.center, 3.5, 0.5);
  return best;
}

function interact() {
  if (player.mode === 'sit') {
    player.standUp();
    return;
  }
  if (!target) return;
  if (target.kind === 'duck') collectDuck(target.obj);
  else if (target.kind === 'seat') player.sit(target.obj, time);
  else if (target.kind === 'portal') ui.toast('Warm light, the sound of distant water. The deeper rooms are still filling.', 5000);
}

function collectDuck(d) {
  if (d.found) return;
  ducks.collect(d, time);
  found.add(d.id);
  persist();
  audio.squeak();
  audio.chime(3);
  const n = ducks.foundCount;
  ui.duckCount(n, DUCKS.length);
  if (n === DUCKS.length) ui.toast(`You found ${d.name}. That's all ten. The water feels a little warmer.`, 7000);
  else ui.toast(`You found ${d.name}.  ${n} of ${DUCKS.length} rubber ducks.`, 4000);
  if (n === 1) hint('ducks', 'Ducks hide everywhere: on loungers, in corners, even at the bottom of pools.', 4.5, 6000);
}

function autoCollect() {
  for (const d of ducks.items) {
    if (d.found) continue;
    const dx = d.center.x - player.x;
    const dz = d.center.z - player.z;
    const horiz = Math.hypot(dx, dz);
    const dy = d.center.y - camera.position.y;
    if (horiz < 0.65 && dy > -1.9 && dy < 0.6) collectDuck(d);
  }
}

// ---- zones, drips, fountain ------------------------------------------------

let zone = 0;
const zoneShown = {};
function updateZone() {
  const z = L.grid.zoneAt(player.x, player.z);
  if (!z || z === zone) return;
  zone = z;
  const info = ZONES[z];
  audio.setReverb(info.reverb);
  if (time - (zoneShown[z] ?? -1e9) > 60) {
    zoneShown[z] = time;
    ui.zoneTitle(info.name, info.sub);
  }
}

let nextDrip = 3;
const right = new Vector3();
function updateDrips() {
  if (time < nextDrip) return;
  nextDrip = time + 0.7 + Math.random() * 3;
  for (let k = 0; k < 10; k++) {
    const ox = (Math.random() - 0.5) * 26;
    const oz = (Math.random() - 0.5) * 26;
    const x = player.x + ox;
    const z = player.z + oz;
    if (!L.grid.isWater(Math.floor(x), Math.floor(z))) continue;
    water.addRipple(x, z, 0.45, time);
    if (camera.position.y > WATER) {
      right.set(1, 0, 0).applyQuaternion(camera.quaternion);
      const len = Math.hypot(ox, oz) || 1;
      audio.drip((ox * right.x + oz * right.z) / len, len);
    }
    return;
  }
}

let nextFountainRipple = 0;
function updateFountain() {
  if (!props.fountainHit || time < nextFountainRipple) return;
  nextFountainRipple = time + 0.9;
  if (camera.position.distanceTo(props.fountainHit) > 30) return;
  water.addRipple(props.fountainHit.x + (Math.random() - 0.5) * 0.3, props.fountainHit.z + (Math.random() - 0.5) * 0.3, 0.8, time);
}

player.on.step = (type, intensity) => audio.step(type, intensity);
player.on.ripple = (x, z, s) => water.addRipple(x, z, s, time);
player.on.splash = (s, x, z) => {
  audio.splash(s);
  water.addRipple(x, z, Math.min(1.6, s + 0.4), time);
};
player.on.stroke = (under) => audio.stroke(under);
player.on.bubbles = () => audio.bubbles();
player.on.land = (impact, depth) => audio.land(impact, depth);
player.on.jump = (depth) => {
  if (depth > 0.05) audio.step('splash', 1);
};

// ---- flow ------------------------------------------------------------------

function titleCamera(t) {
  const a = t * 0.025 + 2.3;
  camera.position.set(121.5 + Math.cos(a) * 14.5, 2.3 + Math.sin(t * 0.12) * 0.25, 55.5 + Math.sin(a) * 14.5);
  camera.lookAt(121.5, 1.2, 55.5);
}

function enter() {
  if (state !== 'title') return;
  state = 'intro';
  audio.start(settings);
  audio.resume();
  requestLock();
  ui.showTitle(false);
  ui.fade(1, 1.2);
  setTimeout(() => {
    player.spawnFloating(L.spawn.x, L.spawn.z, L.spawn.yaw, time);
    if (props.fountainHit) audio.setFountain(props.fountainHit.x, 0.5, props.fountainHit.z);
    state = 'play';
    ui.showHUD(true);
    ui.dimHUD(true);
    ui.fade(0, 3.5);
    hint('float', "You're floating on your back. Look around with the mouse.", 3, 6000);
    hint('stand', 'Press F to stop floating.', 10, 6000, () => player.mode === 'float');
    if (locked === false && !dragLook) setPaused(true);
  }, 1300);
}

let under = 0;
let last = performance.now();
const listenerFwd = new Vector3();
const listenerUp = new Vector3();

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  time += dt;
  env.uTime.value = time;

  if (state === 'loading' || state === 'title' || (state === 'intro' && player.mode !== 'float')) {
    titleCamera(time);
  } else {
    if (state === 'play') {
      readInput();
      player.update(dt, input, time);
      input.jumpPressed = false;
      autoCollect();
      target = findTarget();
      if (!target) ui.prompt(null);
      else if (target.kind === 'duck') ui.prompt('Pick up the duck');
      else if (target.kind === 'seat') ui.prompt('Sit and rest');
      else if (target.kind === 'portal') ui.prompt('Listen');
      else if (target.kind === 'stand') ui.prompt('Stand up');
      updateZone();
      updateHints();
    }
    camera.position.copy(player.camPos);
    camera.rotation.set(player.pitch, player.yaw, player.roll);
  }
  camera.updateMatrixWorld();

  ducks.update(time);
  props.update(dt, time, current);

  const camUnder = camera.position.y < WATER - 0.01 ? 1 : 0;
  under += (camUnder - under) * Math.min(1, dt * 12);
  scene.fog.color.copy(fogBase).lerp(fogUnder, under);
  scene.fog.density = preset.fogDensity * (settings.cozy ? 0.8 : 1) * (1 - under) + 0.17 * under;

  if (audio.ready) {
    audio.setImmersion(under, player.mode === 'float' && state === 'play' ? 1 : 0);
    camera.getWorldDirection(listenerFwd);
    listenerUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    audio.setListener(camera.position, listenerFwd, listenerUp);
    audio.update();
  }
  if (state === 'play' || state === 'paused') updateDrips();
  updateFountain();

  water.renderReflection(renderer, scene, camera);
  post.u.uTime.value = time;
  post.u.uUnder.value = under;
  post.render(dt);
}

if (import.meta.env.DEV) {
  window.__sw = { player, camera, scene, renderer, env, settings, applyPreset, onSetting, water, props, ducks, L, post,
    get state() { return state; }, set state(v) { state = v; }, input, enter, setPaused, PRESETS, hemi, audio,
    view(x, z, yaw, pitch = 0, y = 1.67) {
      document.getElementById('title-card').style.display = 'none';
      state = 'paused';
      player.mode = 'walk';
      Object.assign(player, { x, z, yaw, pitch, foot: y - 1.62, eye: y });
      player.camPos.set(x, y, z);
    } };
}

// Compile shaders before letting the player in, so the first seconds do not stutter.
ui.setLoading('Filling the pools…');
titleCamera(0);
camera.updateMatrixWorld();
requestAnimationFrame(frame);
setTimeout(() => {
  try {
    renderer.compile(scene, camera);
  } catch {
    /* compile is an optimisation only */
  }
  state = 'title';
  ui.setLoading('');
  ui.enableEnter(enter);
}, 50);
