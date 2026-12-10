import {
  ACESFilmicToneMapping,
  FogExp2,
  HemisphereLight,
  Object3D,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Scene,
  SpotLight,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import { CELL, DEFAULT_SETTINGS, PLAYER, SCP, SIGHT, WALL_H } from './config.js';
import { Level, cellCenter } from './level.js';
import { Scp096 } from './scp096.js';
import { AudioEngine } from './audio.js';
import { grainFrames } from './textures.js';

// ---- settings ----------------------------------------------------------------

const STORE_KEY = 'dontlook.v1';
const settings = (() => {
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(localStorage.getItem(STORE_KEY) || '{}').settings || {}) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
})();
function persist() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ settings }));
  } catch {
    /* storage unavailable */
  }
}

// ---- renderer & scene ----------------------------------------------------------

const canvas = document.getElementById('scene');
const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.outputColorSpace = SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFSoftShadowMap;

const FOG_DENSITY = 0.06;
const scene = new Scene();
scene.fog = new FogExp2(0x030304, FOG_DENSITY);
scene.background = scene.fog.color;
const camera = new PerspectiveCamera(72, 1, 0.05, 120);
camera.rotation.order = 'YXZ';
scene.add(camera);
scene.add(new HemisphereLight(0x2a3444, 0x0a0a0a, 0.35));

const flashlight = new SpotLight(0xfff1d6, 24, 24, 0.5, 0.6, 1.7);
flashlight.position.set(0.18, -0.15, 0.1);
flashlight.castShadow = true;
flashlight.shadow.mapSize.set(1024, 1024);
flashlight.shadow.camera.near = 0.05; // the kill lunge brings its face ~0.6 m from the lens
flashlight.shadow.bias = -0.0008;
const flashTarget = new Object3D();
flashTarget.position.set(0.1, -0.3, -6);
camera.add(flashlight, flashTarget);
flashlight.target = flashTarget;

const level = new Level();
scene.add(level.group);
const scp = new Scp096(level);
scene.add(scp.group);
const audio = new AudioEngine();
scp.onStep = (pos, running) => audio.scpStep(running);

// ---- touch ---------------------------------------------------------------------

// Phones and tablets: a floating stick under the left thumb, drag-to-look under the right,
// and on-screen buttons. Switched on by a coarse pointer or the first real touch.
const touch = { on: false, mx: 0, my: 0, run: false };
function enableTouch() {
  if (touch.on) return;
  touch.on = true;
  document.body.classList.add('touch');
  resize();
}
if (window.matchMedia('(hover: none) and (pointer: coarse)').matches) enableTouch();
window.addEventListener('touchstart', enableTouch, { once: true, passive: true });

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, touch.on ? 1.25 : 1.5));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();
// phones: pause when turned upright, or when the app goes to the background
window.addEventListener('resize', () => {
  if (touch.on && state === 'playing' && window.innerHeight > window.innerWidth) pause();
  placeStick();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
});

// ---- DOM -----------------------------------------------------------------------

const $ = (id) => document.getElementById(id);
const ui = {
  title: $('title-card'),
  start: $('start-btn'),
  loading: $('loading'),
  end: $('end-card'),
  pause: $('pause'),
  prompt: $('prompt'),
  toast: $('toast'),
  warning: $('warning'),
  exposure: $('exposure'),
  exposureBar: document.querySelector('#exposure .bar i'),
  stamina: $('stamina'),
  staminaBar: document.querySelector('#stamina .bar i'),
  objective: $('objective-text'),
  cards: [...document.querySelectorAll('#objective .cards span')],
  hint: $('controls-hint'),
  vignette: $('vignette'),
  red: $('redflash'),
  grain: $('grain'),
  blackout: $('blackout'),
};
const grain = grainFrames(4);
let grainIdx = 0;

let toastTimer = 0;
function toast(text, seconds = 3) {
  ui.toast.innerHTML = text;
  ui.toast.classList.add('show');
  toastTimer = seconds;
}

function setOverlay(el, on) {
  el.classList.toggle('visible', on);
}

// ---- state ---------------------------------------------------------------------

const player = {
  pos: new Vector3(),
  vel: new Vector3(),
  yaw: 0,
  pitch: 0,
  stamina: PLAYER.staminaMax,
  exhausted: false,
  hidden: false,
  locker: null,
  lockerCell: null,
  eyesClosed: false,
  flashlight: true,
  keys: new Set(),
  bob: 0,
  lastStep: 0,
};

let state = 'title'; // title | playing | paused | dying | dead | won
let exposure = 0;
let lastSeen = 0;
let elapsed = 0;
let dyingT = 0;
let hearTimer = 0;
let shake = 0;
let gateOpening = -1;
let hadLock = false;
let time = 0;

const keys = new Set();

function resetGame() {
  level.reset();
  const [sc, sr] = level.start;
  player.pos.copy(cellCenter(sc, sr));
  player.yaw = -Math.PI / 2 - 0.4; // look east into the room
  player.pitch = 0;
  player.vel.set(0, 0, 0);
  player.stamina = PLAYER.staminaMax;
  player.exhausted = false;
  player.hidden = false;
  player.locker = null;
  player.eyesClosed = false;
  player.flashlight = true;
  player.keys.clear();
  scp.reset(...level.scpStart);
  exposure = 0;
  elapsed = 0;
  gateOpening = -1;
  shake = 0;
  audio.setVoiceMode('sob');
  document.body.classList.remove('eyes-closed', 'in-locker');
  ui.blackout.style.opacity = 0;
  updateObjective();
}

function attractPose() {
  // title backdrop: SCP-096 crouched under the red light at the end of the corridor
  scp.reset(13, 12);
  scp.state = 'sit';
  scp.sitYaw = Math.PI;
  scp.yaw = Math.PI;
  player.pos.copy(cellCenter(10, 12));
  player.yaw = -Math.PI / 2;
  player.pitch = -0.03;
  player.flashlight = true;
}

function startGame() {
  audio.init();
  audio.resume();
  audio.setVolume(settings.volume);
  resetGame();
  state = 'playing';
  document.body.classList.add('playing');
  setOverlay(ui.title, false);
  setOverlay(ui.end, false);
  setOverlay(ui.pause, false);
  lockPointer();
  $('t-light').classList.remove('off');
  if (touch.on) {
    touch.run = false;
    $('t-run').classList.remove('on');
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) {
      el.requestFullscreen({ navigationUI: 'hide' })
        .then(() => screen.orientation?.lock?.('landscape'))
        .catch(() => {});
    }
  }
  ui.hint.classList.remove('fade');
  setTimeout(() => ui.hint.classList.add('fade'), 14000);
  toast('The power is out. Its cell is open.<br>Find three keycards. <b>Don\'t look at its face.</b>', 6);
}

function toTitle() {
  state = 'title';
  document.body.classList.remove('playing', 'eyes-closed', 'in-locker');
  setOverlay(ui.end, false);
  setOverlay(ui.pause, false);
  setOverlay(ui.title, true);
  ui.blackout.style.opacity = 0;
  if (document.pointerLockElement) document.exitPointerLock();
  level.reset();
  attractPose();
  audio.setVoiceMode('sob');
}

function lockPointer() {
  if (touch.on) return;
  try {
    const p = canvas.requestPointerLock();
    if (p && p.catch) p.catch(() => {});
  } catch {
    /* drag-look fallback */
  }
}

function pause() {
  if (state !== 'playing') return;
  state = 'paused';
  setOverlay(ui.pause, true);
  keys.clear();
  releaseStick();
  setEyes(false);
  audio.suspend();
}

function resume() {
  if (state !== 'paused') return;
  state = 'playing';
  setOverlay(ui.pause, false);
  audio.resume();
  lockPointer();
}

function setEyes(closed) {
  player.eyesClosed = closed;
  document.body.classList.toggle('eyes-closed', closed);
}

function updateObjective() {
  ui.cards.forEach((el) => el.classList.toggle('got', player.keys.has(Number(el.dataset.card))));
  ui.objective.textContent =
    player.keys.size < 3 ? `Find the keycards  ${player.keys.size}/3` : 'Reach Gate B in the south-east';
}

const touchify = (text) => text.replace('Hold Space', 'Hold EYES').replace('(E)', '(USE)').replace('(F)', '(LIGHT)');

const TIPS = [
  'Hold Space to close your eyes when you hear crying nearby. It cannot be seen if you cannot see.',
  'Lockers (E) hide you completely while it wanders past.',
  'Its back is safe. Only the face matters, and only if you can see it.',
  'Sprinting is loud. It turns toward noises, and then it is facing you.',
  'When it sits in a corner, its face is buried in its hands. Do not walk around in front of it.',
  'The flashlight (F) shows more, including things you should not see.',
];

function endGame(won) {
  state = won ? 'won' : 'dead';
  document.body.classList.remove('playing', 'eyes-closed', 'in-locker');
  if (document.pointerLockElement) document.exitPointerLock();
  const mins = Math.floor(elapsed / 60);
  const secs = Math.floor(elapsed % 60).toString().padStart(2, '0');
  $('end-eyebrow').textContent = won ? 'Incident report: survivor' : 'Incident report: casualty';
  $('end-title').textContent = won ? 'Escaped' : 'Terminated';
  $('end-text').textContent = won
    ? scp.state === 'chase'
      ? 'The gate slammed shut behind you. Something hit it from the other side, again and again.'
      : 'Gate B seals behind you. Somewhere below, it is still crying.'
    : 'You saw its face. It always finds the ones who do.';
  $('end-stats').textContent = `Time ${mins}:${secs}  ·  Keycards ${player.keys.size}/3`;
  const tip = TIPS[Math.floor(Math.random() * TIPS.length)];
  $('end-tip').textContent = won ? '' : touch.on ? touchify(tip) : tip;
  $('end-again').textContent = won ? 'Play again' : 'Try again';
  setOverlay(ui.end, true);
}

// ---- input ---------------------------------------------------------------------

ui.start.addEventListener('click', startGame);
$('end-again').addEventListener('click', startGame);
$('end-title-btn').addEventListener('click', toTitle);
$('resume-btn').addEventListener('click', resume);
$('quit-btn').addEventListener('click', toTitle);

for (const input of document.querySelectorAll('[data-setting]')) {
  const key = input.dataset.setting;
  input.value = settings[key];
  input.addEventListener('input', () => {
    settings[key] = Number(input.value);
    if (key === 'volume') audio.setVolume(settings.volume);
    persist();
  });
}

document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas) hadLock = true;
  else if (hadLock && state === 'playing') pause();
});

let dragging = false;
canvas.addEventListener('mousedown', (e) => {
  if (state !== 'playing') return;
  if (e.button === 2) setEyes(true);
  if (!document.pointerLockElement) {
    if (e.button === 0) dragging = true;
    lockPointer();
  }
});
window.addEventListener('mouseup', (e) => {
  if (e.button === 2 && state === 'playing') setEyes(keys.has('Space'));
  if (e.button === 0) dragging = false;
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('mousemove', (e) => {
  if (state !== 'playing') return;
  if (!document.pointerLockElement && !dragging) return;
  const s = 0.0022 * settings.sensitivity;
  player.yaw -= e.movementX * s;
  player.pitch = Math.max(-1.35, Math.min(1.35, player.pitch - e.movementY * s));
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') {
    if (state === 'paused') resume();
    else pause();
    return;
  }
  if (state !== 'playing') return;
  if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Space') setEyes(true);
  if (e.code === 'KeyE') interact();
  if (e.code === 'KeyF') toggleFlashlight();
  if (e.code === 'KeyM') audio.setVolume(audio.volume > 0 ? 0 : settings.volume);
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'Space' && state === 'playing') setEyes(false);
});
window.addEventListener('blur', () => {
  keys.clear();
  if (state === 'playing') setEyes(false);
});

function toggleFlashlight() {
  player.flashlight = !player.flashlight;
  audio.metal(0.04, 1800);
  $('t-light').classList.toggle('off', !player.flashlight);
}

// touch: stick + look
const capture = (el, id) => {
  try {
    el.setPointerCapture(id);
  } catch {
    /* pointer already gone */
  }
};
const touchLayer = $('touch');
const stickEl = $('stick');
const knobEl = $('stick-knob');
const STICK_R = 54;
let stickId = null, stickX = 0, stickY = 0, lookId = null, lookX = 0, lookY = 0;
function placeStick(x, y) {
  stickEl.style.left = `${x ?? 96}px`;
  stickEl.style.top = `${y ?? window.innerHeight - 96}px`;
}
placeStick();
function releaseStick() {
  stickId = null;
  touch.mx = touch.my = 0;
  knobEl.style.transform = '';
  stickEl.classList.remove('active');
  placeStick();
}
touchLayer.addEventListener('pointerdown', (e) => {
  if (e.target.closest('.tbtn')) return;
  e.preventDefault();
  if (e.clientX < window.innerWidth * 0.42 && stickId === null) {
    stickId = e.pointerId;
    stickX = e.clientX;
    stickY = e.clientY;
    placeStick(stickX, stickY);
    stickEl.classList.add('active');
  } else if (lookId === null) {
    lookId = e.pointerId;
    lookX = e.clientX;
    lookY = e.clientY;
  } else return;
  capture(touchLayer, e.pointerId);
});
touchLayer.addEventListener('pointermove', (e) => {
  if (e.pointerId === stickId) {
    let dx = e.clientX - stickX;
    let dy = e.clientY - stickY;
    const d = Math.hypot(dx, dy);
    if (d > STICK_R) { dx *= STICK_R / d; dy *= STICK_R / d; }
    knobEl.style.transform = `translate(${dx}px, ${dy}px)`;
    touch.mx = dx / STICK_R;
    touch.my = dy / STICK_R;
  } else if (e.pointerId === lookId) {
    if (state === 'playing') {
      const s = 0.0052 * settings.sensitivity;
      player.yaw -= (e.clientX - lookX) * s;
      player.pitch = Math.max(-1.35, Math.min(1.35, player.pitch - (e.clientY - lookY) * s));
    }
    lookX = e.clientX;
    lookY = e.clientY;
  }
});
const touchEnd = (e) => {
  if (e.pointerId === stickId) {
    releaseStick();
    // sprint switches itself off once you let go of the stick
    touch.run = false;
    $('t-run').classList.remove('on');
  }
  if (e.pointerId === lookId) lookId = null;
};
touchLayer.addEventListener('pointerup', touchEnd);
touchLayer.addEventListener('pointercancel', touchEnd);

// touch: buttons
function touchButton(id, down, up) {
  const b = $(id);
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    capture(b, e.pointerId);
    b.classList.add('down');
    down();
  });
  const release = () => {
    if (!b.classList.contains('down')) return;
    b.classList.remove('down');
    up?.();
  };
  b.addEventListener('pointerup', release);
  b.addEventListener('pointercancel', release);
  b.addEventListener('lostpointercapture', release);
  b.addEventListener('contextmenu', (e) => e.preventDefault());
}
touchButton('t-eyes', () => state === 'playing' && setEyes(true), () => state === 'playing' && setEyes(keys.has('Space')));
touchButton('t-use', () => state === 'playing' && interact());
touchButton('t-run', () => {
  touch.run = !touch.run;
  $('t-run').classList.toggle('on', touch.run);
});
touchButton('t-light', () => state === 'playing' && toggleFlashlight());
touchButton('t-pause', () => (state === 'paused' ? resume() : pause()));

// ---- interaction -----------------------------------------------------------------

const fwd = new Vector3();
function lookDir() {
  return fwd.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
}

function findInteractable() {
  if (player.hidden) return { kind: 'leave', text: '<kbd>E</kbd> leave the locker' };
  const d = lookDir();
  const facing = (p, minDot) => {
    const v = new Vector3(p.x - player.pos.x, 0, p.z - player.pos.z);
    const len = v.length();
    return { len, ok: len < 0.01 || v.divideScalar(len).dot(d) > minDot };
  };
  for (const k of level.keycards) {
    if (k.taken) continue;
    const f = facing(k.pos, 0.4);
    if (f.len < 1.7 && f.ok) return { kind: 'key', k, text: `<kbd>E</kbd> take keycard L${k.id}` };
  }
  for (const lk of level.lockers) {
    const front = lk.pos.clone().addScaledVector(lk.dir, 0.7);
    const f = facing(front, 0.2);
    if (f.len < 1.15 && f.ok) return { kind: 'locker', lk, text: '<kbd>E</kbd> hide in locker' };
  }
  const f = facing(level.exit.pos, 0.3);
  if (f.len < 2.3 && f.ok && gateOpening < 0) {
    return player.keys.size === 3
      ? { kind: 'gate', text: '<kbd>E</kbd> open Gate B' }
      : { kind: 'gate-locked', text: `Gate B locked: keycards ${player.keys.size}/3` };
  }
  return null;
}

function makeNoise(radius) {
  const d = scp.pos.distanceTo(player.pos);
  const r = level.lineOfSight(player.pos, scp.pos) ? radius : radius * 0.6;
  if (d < r) scp.hear(player.pos);
}

function interact() {
  const it = findInteractable();
  if (!it) return;
  if (it.kind === 'key') {
    it.k.taken = true;
    it.k.card.visible = it.k.halo.visible = false;
    player.keys.add(it.k.id);
    audio.pickup();
    updateObjective();
    toast(player.keys.size < 3 ? `Keycard L${it.k.id} acquired` : 'All keycards acquired. <b>Get to Gate B.</b>', 3);
    if (player.keys.size === 3) level.setExitUnlocked();
  } else if (it.kind === 'locker') {
    player.hidden = true;
    player.locker = it.lk;
    player.preLocker = player.pos.clone();
    player.pos.copy(it.lk.pos).addScaledVector(it.lk.dir, 0.06);
    const [c, r] = level.cellOf(it.lk.pos);
    player.lockerCell = [c + Math.round(it.lk.dir.x), r + Math.round(it.lk.dir.z)];
    player.yaw = it.lk.yaw;
    player.pitch = 0;
    setEyes(false);
    document.body.classList.add('in-locker');
    audio.metal(0.22, 320);
    makeNoise(5);
  } else if (it.kind === 'leave') {
    const lk = player.locker;
    player.hidden = false;
    player.locker = null;
    player.pos.copy(lk.pos).addScaledVector(lk.dir, 0.95);
    document.body.classList.remove('in-locker');
    audio.metal(0.22, 300);
    makeNoise(5);
  } else if (it.kind === 'gate') {
    gateOpening = 0;
    audio.gate();
    toast('Gate B opening&hellip;', 2.5);
    makeNoise(16);
  } else if (it.kind === 'gate-locked') {
    audio.denied();
  }
}

// ---- per-frame -----------------------------------------------------------------

const facePos = new Vector3();
const ndc = new Vector3();
const camDir = new Vector3();

function computeExposure() {
  if (player.hidden || player.eyesClosed) return 0;
  scp.facePosition(facePos);
  const dist = facePos.distanceTo(camera.position);
  if (dist > SIGHT.maxDist) return 0;
  ndc.copy(facePos).project(camera);
  if (ndc.z > 1 || Math.abs(ndc.x) > 1.02 || Math.abs(ndc.y) > 1.02) return 0;
  if (!level.lineOfSight(camera.position, facePos)) return 0;
  const facing = scp.faceExposure(camera.position);
  if (facing <= 0) return 0;
  camera.getWorldDirection(camDir);
  const toFace = facePos.clone().sub(camera.position).normalize();
  const inBeam = player.flashlight && toFace.dot(camDir) > Math.cos(0.5) ? Math.max(0, 1 - dist / 22) : 0;
  const lit = Math.max(level.lightAt(facePos), inBeam, dist < 4 ? 1 : 0);
  const light = 0.25 + 0.75 * lit;
  const center = 1 - Math.min(1, Math.hypot(ndc.x, ndc.y)) * 0.65;
  const prox = Math.max(0.3, Math.min(1.5, 1.5 - dist / 14));
  const fog = Math.exp(-Math.pow(FOG_DENSITY * dist, 2));
  return SIGHT.rate * center * prox * light * facing * fog;
}

function updatePlayer(dt) {
  if (player.hidden) {
    const lk = player.locker;
    let dy = player.yaw - lk.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    player.yaw = lk.yaw + Math.max(-0.75, Math.min(0.75, dy));
    player.pitch = Math.max(-0.45, Math.min(0.45, player.pitch));
    player.vel.set(0, 0, 0);
    return;
  }
  const f = lookDir();
  const right = new Vector3(-f.z, 0, f.x);
  const wish = new Vector3();
  if (keys.has('KeyW') || keys.has('ArrowUp')) wish.add(f);
  if (keys.has('KeyS') || keys.has('ArrowDown')) wish.sub(f);
  if (keys.has('KeyD') || keys.has('ArrowRight')) wish.add(right);
  if (keys.has('KeyA') || keys.has('ArrowLeft')) wish.sub(right);
  let analog = 1;
  const stick = Math.min(1, Math.hypot(touch.mx, touch.my));
  if (stick > 0.15 && wish.lengthSq() === 0) {
    wish.addScaledVector(f, -touch.my).addScaledVector(right, touch.mx);
    analog = Math.max(0.35, Math.min(1, (stick - 0.15) / 0.7)); // a light push creeps
  }
  const moving = wish.lengthSq() > 0;
  if (moving) wish.normalize();

  const wantsSprint = (keys.has('ShiftLeft') || keys.has('ShiftRight') || touch.run) && moving && !player.eyesClosed;
  const sprinting = wantsSprint && !player.exhausted && player.stamina > 0;
  if (sprinting) {
    player.stamina = Math.max(0, player.stamina - dt);
    if (player.stamina === 0) player.exhausted = true;
  } else {
    player.stamina = Math.min(PLAYER.staminaMax, player.stamina + dt * 0.6);
    if (player.exhausted && player.stamina > 1.5) player.exhausted = false;
  }
  let speed = player.eyesClosed ? PLAYER.blind : sprinting ? PLAYER.sprint : PLAYER.walk;
  if (player.exhausted) speed *= 0.8;
  if (!sprinting) speed *= analog;
  const k = 1 - Math.exp(-dt * 10);
  player.vel.lerp(wish.multiplyScalar(speed), k);
  player.pos.addScaledVector(player.vel, dt);
  level.collide(player.pos, PLAYER.radius);
  // don't walk through SCP-096 itself
  const dx = player.pos.x - scp.pos.x;
  const dz = player.pos.z - scp.pos.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.6 && d > 0.001) {
    player.pos.x = scp.pos.x + (dx / d) * 0.6;
    player.pos.z = scp.pos.z + (dz / d) * 0.6;
  }

  const v = player.vel.length();
  player.bob += dt * v * 2.3;
  const step = Math.floor(player.bob / Math.PI);
  if (step !== player.lastStep && v > 0.4) {
    player.lastStep = step;
    audio.footstep(sprinting);
  }
  player.sprinting = sprinting;
  player.moving = v > 0.4;
}

function updateCamera(dt) {
  const bobY = player.hidden ? 0 : Math.sin(player.bob * 2) * 0.035 * Math.min(1, player.vel.length() / 2);
  camera.position.set(player.pos.x, PLAYER.eye + bobY, player.pos.z);
  camera.rotation.set(player.pitch, player.yaw, 0);
  if (shake > 0) {
    camera.position.x += (Math.random() - 0.5) * shake * 0.08;
    camera.position.y += (Math.random() - 0.5) * shake * 0.08;
    camera.rotation.z = (Math.random() - 0.5) * shake * 0.03;
  }
}

function updateFlashlight(dread) {
  let k = player.flashlight && !player.hidden ? 1 : 0;
  if (k && dread > 0.5 && Math.random() < (dread - 0.5) * 0.35) k = 0.1;
  flashlight.intensity = 24 * k;
}

function updateDying(dt) {
  dyingT += dt;
  // the camera is dragged around to face it as it lunges
  scp.facePosition(facePos);
  const want = Math.atan2(-(facePos.x - camera.position.x), -(facePos.z - camera.position.z));
  let dy = want - player.yaw;
  while (dy > Math.PI) dy -= Math.PI * 2;
  while (dy < -Math.PI) dy += Math.PI * 2;
  player.yaw += dy * Math.min(1, dt * 12);
  const flat = Math.hypot(facePos.x - camera.position.x, facePos.z - camera.position.z);
  const wantPitch = Math.atan2(facePos.y - camera.position.y, flat);
  player.pitch += (wantPitch - player.pitch) * Math.min(1, dt * 10);
  // keep it at lunge distance: its face ends up ~0.6 m from the camera, at eye level.
  // Too close and the camera would sit inside its body, so the player is knocked back.
  const toCam = new Vector3(player.pos.x - scp.pos.x, 0, player.pos.z - scp.pos.z);
  const d = toCam.length() || 0.001;
  toCam.divideScalar(d);
  const lunge = 1.45;
  if (d > lunge) scp.pos.addScaledVector(toCam, Math.min(d - lunge, dt * 6));
  else if (d < lunge) {
    player.pos.addScaledVector(toCam, Math.min(lunge - d, dt * 4));
    level.collide(player.pos, PLAYER.radius);
    const d2 = Math.hypot(player.pos.x - scp.pos.x, player.pos.z - scp.pos.z);
    if (d2 < lunge) scp.pos.addScaledVector(toCam, d2 - lunge); // pinned against a wall: it backs off instead
  }
  shake = 1.1; // any harder and the face jitters out of frame at this range
  if (dyingT > 0.85 && ui.blackout.style.opacity !== '1') {
    ui.blackout.style.transition = 'opacity 0.08s';
    ui.blackout.style.opacity = 1;
  }
  if (dyingT > 2.2) {
    ui.blackout.style.transition = '';
    endGame(false);
  }
}

function killPlayer() {
  state = 'dying';
  dyingT = 0;
  scp.state = 'kill';
  if (player.hidden) {
    // it tears the locker open
    player.hidden = false;
    document.body.classList.remove('in-locker');
    audio.metal(0.6, 180);
  }
  setEyes(false);
  audio.death();
  audio.setVoiceMode('off');
}

function updateHud(dt, rate, dread) {
  ui.exposure.classList.toggle('active', exposure > 0.01);
  ui.exposureBar.style.width = `${Math.min(1, exposure) * 100}%`;
  ui.stamina.classList.toggle('active', player.stamina < PLAYER.staminaMax - 0.05);
  ui.staminaBar.style.width = `${(player.stamina / PLAYER.staminaMax) * 100}%`;
  ui.staminaBar.style.background = player.exhausted ? '#e5383b' : '';
  ui.warning.style.opacity = rate > 0 ? (0.55 + 0.45 * Math.sin(time * 14)).toFixed(2) : '0';
  const it = state === 'playing' ? findInteractable() : null;
  ui.prompt.classList.toggle('show', !!it);
  const promptText = it && (touch.on ? it.text.replace('<kbd>E</kbd>', '<kbd>USE</kbd>') : it.text);
  if (it && ui.prompt.innerHTML !== promptText) ui.prompt.innerHTML = promptText;
  if (touch.on) $('t-use').classList.toggle('ready', !!it);
  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) ui.toast.classList.remove('show');
  }
  ui.vignette.style.opacity = (0.65 + dread * 0.35).toFixed(2);
  const raging = scp.state === 'rage' || scp.state === 'chase';
  ui.red.style.opacity = raging ? (0.35 + 0.3 * Math.sin(time * (scp.state === 'rage' ? 9 : 5))).toFixed(2) : (exposure * 0.4).toFixed(2);
  ui.grain.style.opacity = (0.06 + dread * 0.22 + exposure * 0.3).toFixed(3);
}

function updatePlaying(dt) {
  elapsed += dt;
  updatePlayer(dt);
  updateCamera(dt);
  scp.update(dt, time, player);

  // looking at its face
  let rate = 0;
  if (!['rage', 'chase', 'kill'].includes(scp.state)) {
    rate = computeExposure();
    if (rate > 0) {
      exposure += rate * dt;
      lastSeen = time;
    } else if (time - lastSeen > SIGHT.decayDelay) {
      exposure = Math.max(0, exposure - SIGHT.decay * dt);
    }
    if (exposure >= 1 && scp.trigger()) {
      audio.setVoiceMode('scream');
      toast('<b>It saw you see it.</b><br>Run.', 4);
      exposure = 1;
    }
  } else {
    exposure = Math.max(0, exposure - dt * 0.15);
  }

  // noises it can hear
  hearTimer -= dt;
  if (hearTimer <= 0) {
    hearTimer = 0.4;
    if (!player.hidden && player.moving) makeNoise(player.sprinting ? 13 : player.eyesClosed ? 2.2 : 3.5);
  }

  const dist = scp.pos.distanceTo(player.pos);
  if (scp.state === 'chase' && dist < SCP.catchDist + (player.hidden ? 0.5 : 0)) {
    killPlayer();
  }

  // the gate
  if (gateOpening >= 0) {
    gateOpening += dt;
    const k = Math.min(1, gateOpening / 2.6);
    level.exit.door.position.y = (WALL_H - 0.5) / 2 + k * (WALL_H - 0.6);
    if (k >= 1 && state === 'playing') endGame(true);
  }

  const raging = scp.state === 'rage' || scp.state === 'chase';
  const near = Math.max(0, 1 - dist / 16);
  const dread = Math.min(1, raging ? 1 : Math.max(near * 0.75, exposure));
  shake = scp.state === 'rage' ? 0.6 : scp.state === 'chase' ? Math.max(0.15, 1 - dist / 12) : 0;
  if (scp.state !== 'rage' && scp.state !== 'chase') audio.setVoiceMode('sob');
  audio.setDread(dread, exposure, player.hidden ? 0.6 : player.exhausted ? 1 : 0);
  audio.setVoiceListener(camera, scp.pos, !level.lineOfSight(camera.position, scp.pos));
  level.updateLights(dt, time, raging ? 0.6 : near * 0.15);
  updateFlashlight(dread);
  updateHud(dt, rate, dread);
}

let last = performance.now();
let grainT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  time += dt;

  if (state === 'playing') updatePlaying(dt);
  else if (state === 'dying') {
    scp.update(dt, time, player);
    updateDying(dt);
    updateCamera(dt);
    updateHud(dt, 0, 1);
  } else if (state === 'title') {
    player.yaw = -Math.PI / 2 + Math.sin(time * 0.15) * 0.06;
    player.pitch = -0.03 + Math.sin(time * 0.23) * 0.015;
    player.pos.x = cellCenter(10, 12).x + Math.sin(time * 0.1) * 0.6;
    updateCamera(dt);
    scp.animate(dt, time, 0);
    scp.group.rotation.y = scp.yaw;
    level.updateLights(dt, time, 0);
    updateFlashlight(0);
  }

  grainT += dt;
  if (grainT > 0.05) {
    grainT = 0;
    grainIdx = (grainIdx + 1) % grain.length;
    ui.grain.style.backgroundImage = `url(${grain[grainIdx]})`;
    ui.grain.style.backgroundPosition = `${Math.floor(Math.random() * 256)}px ${Math.floor(Math.random() * 256)}px`;
  }
  if (state !== 'paused') renderer.render(scene, camera);
}

// ---- boot ----------------------------------------------------------------------

attractPose();
updateCamera(0);
renderer.compile(scene, camera);
ui.start.disabled = false;
ui.loading.textContent = 'Emergency power restored.';
requestAnimationFrame(frame);

// small hook for debugging in the console
window.__dontlook = { level, scp, player, flashlight, camera, get state() { return state; }, get exposure() { return exposure; }, CELL };
