import {
  ACESFilmicToneMapping, FogExp2, PCFSoftShadowMap, PerspectiveCamera, Scene, SRGBColorSpace, Vector3,
  WebGLRenderer,
} from 'three';
import { CAMERA, QUALITY, SUN_AZIMUTH } from './config.js';
import { Atmosphere } from './sky/atmosphere.js';
import { SkyDome } from './sky/skydome.js';
import { CloudDeck, CloudPuffs, CloudSea } from './sky/clouds.js';
import { Lights } from './sky/lights.js';
import { Post } from './post.js';
import { cloudClusters, DECK, DOWNDRAFTS, PLACES, STORM_RADIUS, STREAMS, THERMALS } from './world/layout.js';
import { LANDMARKS } from './world/landmarks.js';
import { Weather } from './weather/weather.js';
import { AirFX } from './world/airfx.js';
import { World } from './world/world.js';
import { AirField } from './flight/air.js';
import { Flight } from './flight/flight.js';
import { Glider } from './flight/glider.js';
import { FlightCamera } from './camera.js';
import { Input } from './input.js';
import { installWorldTaste } from './world-taste-hook.js';
import { DebugPanel, FreeCamera } from './debug.js';
import { fade, Game } from './gameplay/game.js';
import { Hud } from './ui/hud.js';
import { Menus } from './ui/menus.js';
import { Save } from './save.js';

const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');
// ?hud=0 is recording mode: no HUD and no menus at all.
const RECORD = params.get('hud') === '0';
if (RECORD) document.body.classList.add('hud-off', 'record');
const quality = QUALITY[params.get('q') || 'balanced'] || QUALITY.balanced;

// ---- renderer ----------------------------------------------------------------------------------------

const canvas = document.getElementById('scene');
const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.outputColorSpace = SRGBColorSpace;
renderer.toneMapping = ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFSoftShadowMap;
const pixelRatio = () => Math.max(1, Math.min(window.devicePixelRatio || 1, 2));
renderer.setPixelRatio(pixelRatio());
renderer.setSize(innerWidth, innerHeight, false);

const scene = new Scene();
scene.fog = new FogExp2(0x000000, 0.0001); // enables USE_FOG; the colour and density come from Atmosphere
const camera = new PerspectiveCamera(CAMERA.fov, innerWidth / innerHeight, CAMERA.near, CAMERA.far);

// ---- world -------------------------------------------------------------------------------------------

const atmo = new Atmosphere();
atmo.t = Number(params.get('t') ?? 0.08);
atmo.storm = Number(params.get('storm') ?? 0);

const sky = new SkyDome(atmo);
scene.add(sky.mesh);
const sea = new CloudSea(atmo, { segments: quality.seaSegments });
scene.add(sea.mesh);
const clusters = cloudClusters();
const puffs = new CloudPuffs(atmo, clusters, { scale: quality.puffScale });
scene.add(puffs.mesh);
const deck = new CloudDeck(atmo, DECK);
scene.add(...deck.group);
const lights = new Lights(scene, atmo, { shadowSize: quality.shadowSize });
const post = new Post(renderer, scene, camera, { bloom: quality.bloom });

const air = new AirField({ thermals: THERMALS, streams: STREAMS, downdrafts: DOWNDRAFTS });
const airfx = new AirFX(air);
scene.add(...airfx.group);
air.storm = { x: PLACES.storm.x, z: PLACES.storm.z, radius: STORM_RADIUS, strength: 0 };
const world3d = new World(atmo, air, { fieldScale: quality.fieldScale ?? 1 });
scene.add(...world3d.objects);
const weather = new Weather({ atmo, air, world: world3d, glowSprite: LANDMARKS.glowSprite, quality });
scene.add(...weather.group);

// ---- the glider --------------------------------------------------------------------------------------

const input = new Input(canvas);
const flight = new Flight();
const glider = new Glider(atmo);
scene.add(glider.group, glider.trails.mesh);
const flightCam = new FlightCamera(camera);

flight.reset(world3d.sites.launch.clone(), 0);
// ?at=<site> starts 160 m short of a place, 40 m above it, flying toward it (for testing).
const AT = params.get('at');
const atSite = AT && (world3d.sites[AT] || PLACES[AT]);
if (atSite) {
  const from = new Vector3(atSite.x - 60, atSite.y + 40, atSite.z + 150);
  flight.reset(from, Math.atan2(-(atSite.x - from.x), -(atSite.z - from.z)));
}
// ?stream=N starts inside wind stream N, flying along it (for testing).
if (params.has('stream') && air.streams[Number(params.get('stream'))]) {
  const s = air.streams[Number(params.get('stream'))];
  const i = Math.round(s.pts.length * 0.15);
  flight.reset(s.pts[i].clone().add(new Vector3(0, 6, 0)), Math.atan2(-s.tans[i].x, -s.tans[i].z));
}

if (atSite || params.has('stream')) weather.snap(flight.position, { t: params.has('t'), storm: params.has('storm') });

// ---- the game ------------------------------------------------------------------------------------------

const settings = Save.settings();
const hud = new Hud(document.getElementById('hud'));
const menus = new Menus(document.getElementById('menus'));
const game = new Game({
  scene, camera, atmo, world: world3d, weather, air, flight, glider, flightCam, input, hud, menus,
  glowSprite: LANDMARKS.glowSprite, settings,
});

function requestLock() {
  if (input.locked || !canvas.requestPointerLock) return;
  try {
    const p = canvas.requestPointerLock();
    if (p && p.catch) p.catch(() => {});
  } catch { /* the drag fallback still works */ }
}

function begin(start) {
  requestLock();
  menus.hide();
  fade(1, 0.6);
  setTimeout(() => {
    start();
    input.enabled = true;
    fade(0, 1.4);
  }, 650);
}

function showTitle() {
  game.mode = 'title';
  input.enabled = false;
  // Recordings and check shots open on the live sky with no menu over it.
  if (RECORD || params.has('cam')) return;
  const saved = Save.load();
  menus.showTitle({
    canContinue: !!saved,
    onNew: () => begin(() => game.startNew()),
    onContinue: () => begin(() => game.restore(Save.load() ?? {})),
  });
}

let pausedAt = 0;
let resumedAt = -1e9;
function pause() {
  if (game.paused || game.mode === 'title' || game.mode === 'finale') return;
  game.paused = true;
  pausedAt = performance.now();
  input.enabled = false;
  input.keys.clear();
  menus.showPause({
    onResume: resume,
    onQuit: () => location.reload(),
    log: () => ({ found: game.found, upgrades: game.upgrades }),
    settings,
    onSettings: (s) => { Save.storeSettings(s); game.applySettings(); },
  });
}
function resume() {
  if (!game.paused) return;
  game.paused = false;
  resumedAt = performance.now();
  input.enabled = true;
  menus.hide();
  // Try to capture the mouse again. Chrome refuses or drops a capture asked for from the Esc key; that
  // must not count as the player letting go of the mouse (the next click on the view captures it).
  requestLock();
}
addEventListener('keydown', (e) => {
  if (e.code !== 'Escape' && e.code !== 'KeyP') return;
  if (performance.now() - pausedAt < 400) return;   // the same Esc already paused via the lock change
  if (game.paused) resume();
  else pause();
});
// Esc while the mouse is captured releases the capture before the page sees the key: pause on that.
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && !RECORD && performance.now() - resumedAt > 1000) pause();
});

if (params.has('mission')) game.debugMission(Number(params.get('mission')));
else if (params.has('walk')) game.debugWalk(params.get('walk'));
else if (atSite || params.has('stream')) game.debugFly();
else if (params.has('play')) { game.noSave = true; game.startNew({ keepSave: true }); }
else showTitle();

// ---- cameras for the world-taste check ---------------------------------------------------------------

// Each check camera has its own glider pose, time of day and camera offset in the glider's flat frame
// (side, up, forward, look-forward, look-up).
const yawToward = (from, to) => Math.atan2(-(to.x - from.x), -(to.z - from.z));
const sunAway = new Vector3(-Math.sin(SUN_AZIMUTH), 0, -Math.cos(SUN_AZIMUTH)); // horizontal, away from the sun
const heroAt = new Vector3(95, 574, -6040);
const awayAt = PLACES.gardens.clone().addScaledVector(sunAway, -250).add(new Vector3(0, 18, 0));
const obsAt = PLACES.observatory.clone().add(new Vector3(70, 26, 90));
const firstStream = air.streams.find((s) => s.id === 'first');
const motionAt = firstStream.pts[12].clone();
const stormStream = air.streams.find((s) => s.id === 'storm');
const stormAt = stormStream.pts[14].clone().add(new Vector3(0, 4, 0));
const SHOT_DEFS = {
  // The reveal: out of the storm over the deck, the opening below on the isles, the beacon far ahead.
  hero: { t: 0.6, storm: 0.2, pose: { position: heroAt, yaw: yawToward(heroAt, PLACES.beacon) + 0.08, bank: -0.32, pitch: -0.1 }, cam: [5.5, 3, -12.5, 160, -42] },
  // The outpost at golden hour, the glider just off the end of the launch rail.
  wide: { t: 0.08, pose: { position: new Vector3(6, 426, -118), yaw: 0, bank: 0.05, pitch: -0.06 }, cam: [-240, 70, 40, -70, -20], lookAt: new Vector3(0, 410, -40) },
  // Close on the glider passing the observatory.
  near: { t: 0.2, pose: { position: obsAt, yaw: yawToward(obsAt, PLACES.observatory) + 0.5, bank: 0.3, pitch: -0.05 }, cam: [4.4, 1.2, 0.9, -1, 0.2] },
  // Flying away from the sun toward the wind gardens, lit from behind the camera.
  away: { t: 0.14, pose: { position: awayAt, yaw: yawToward(awayAt, PLACES.gardens), bank: -0.12, pitch: -0.04 }, cam: [-5, 2.6, -15, 60, -6] },
  // Inside the storm: rain, a shaft, the stream glowing through it, a bolt ahead.
  storm: { t: 0.64, storm: 1, pose: { position: stormAt, yaw: Math.atan2(-stormStream.tans[14].x, -stormStream.tans[14].z) - 0.15, bank: 0.25, pitch: -0.05 }, cam: [-6, 2.8, -16, 80, 4] },
  // Riding the first stream, the streaks racing past.
  motion: { t: 0.1, pose: { position: motionAt, yaw: Math.atan2(-firstStream.tans[12].x, -firstStream.tans[12].z), bank: 0, pitch: -0.04 }, cam: [-16, 2.5, 7, 6, 0] },
};
const shotFrame = (pose) => {
  const f = new Vector3(-Math.sin(pose.yaw), 0, -Math.cos(pose.yaw));
  return { f, r: new Vector3(-f.z, 0, f.x) };
};
const SHOTS = {};
for (const [name, d] of Object.entries(SHOT_DEFS)) {
  const { f, r } = shotFrame(d.pose);
  const [side, up, fwd, lookFwd, lookUp] = d.cam;
  const p = d.pose.position;
  const pos = p.clone().addScaledVector(r, side).add(new Vector3(0, up, 0)).addScaledVector(f, fwd);
  const target = d.lookAt ?? p.clone().addScaledVector(f, lookFwd).add(new Vector3(0, lookUp, 0));
  SHOTS[name] = { position: pos.toArray(), target: target.toArray() };
}

const world = { timeScale: 1, mode: 'fly', fixedShot: null, track: new Vector3() };
const free = DEBUG ? new FreeCamera(camera, canvas) : null;

function placeForShot(name) {
  const d = SHOT_DEFS[name];
  world.fixedShot = name;
  atmo.t = d.t;
  atmo.storm = d.storm ?? 0;
  weather.hold = false;
  weather.lightning.mesh.visible = false;
  if (name === 'storm') {
    // A bolt ahead and to the side, held still for the shot.
    const { f, r } = shotFrame(d.pose);
    const at = d.pose.position.clone().addScaledVector(f, 300).addScaledVector(r, 45);
    weather.showcase(new Vector3(at.x, 880, at.z), new Vector3(at.x + 30, 60, at.z - 20));
  }
  game.walker.group.visible = false;
  flight.reset(d.pose.position, d.pose.yaw, 30, d.pose.pitch);
  flight.bank = d.pose.bank;
  flight.updateOrientation();
  flight.frozen = name !== 'motion';
  glider.trails.points = [[], []];
  // The motion shot rides along with the flying glider at the shot's offset.
  world.track.fromArray(SHOTS[name].position).sub(d.pose.position);
}

installWorldTaste({
  camera,
  cameras: SHOTS,
  setTimeScale: (s) => { world.timeScale = s; },
  beforeShot: placeForShot,
  ready: new Promise((resolve) => { world.resolveReady = resolve; }),
});

// ?look=x_y_z_tx_ty_tz pins the camera anywhere (for testing).
if (params.has('look')) {
  const v = params.get('look').split(/[,_]/).map(Number);
  world.fixedShot = 'look';
  camera.position.set(v[0], v[1], v[2]);
  camera.lookAt(v[3], v[4], v[5]);
}

if (DEBUG) window.__ag = { renderer, scene, camera, post, atmo, sea, puffs, sky, lights, flight, glider, air, world: world3d, weather, game, hud, input };
const debug = DEBUG
  ? new DebugPanel(atmo, world, renderer, SHOTS, (name) => window.__worldTaste.setCamera(name), () => {
    world.fixedShot = null;
    flight.frozen = false;
    flightCam.snap();
    if (game.mode === 'title') game.debugFly();
  })
  : null;

// ---- resize & loop -----------------------------------------------------------------------------------

function resize() {
  const pr = pixelRatio();
  renderer.setPixelRatio(pr);
  renderer.setSize(innerWidth, innerHeight, false);
  post.setSize(innerWidth, innerHeight, pr);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  airfx.setScale(innerHeight * pr * 0.9);
  world3d.setScale(innerHeight * pr * 0.9);
}
addEventListener('resize', resize);
resize();

let last = performance.now();
let frames = 0;
let time = 0;
const NO_INPUT = { pitch: 0, roll: 0, boost: false, brake: false };
function frame(now) {
  const rawDt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  const dt = game.paused ? 0 : rawDt * world.timeScale;
  time += dt;

  if (input.hit('KeyH')) document.body.classList.toggle('hud-off');
  if (DEBUG && input.hit('Backquote')) world.mode = world.mode === 'free' ? 'fly' : 'free';

  const fixed = !!world.fixedShot;
  if (fixed) {
    // A check camera: the glider holds its pose (or flies on for the motion shot); the camera is placed.
    flight.update(dt, NO_INPUT, air, time);
    glider.update(dt, {
      position: flight.position, quaternion: flight.quaternion, roll: 0, pitch: 0,
      boost: 0, speed: flight.speed, g: flight.gLoad,
    });
    if (world.fixedShot === 'motion') {
      camera.position.copy(flight.position).add(world.track);
      camera.lookAt(flight.position.x + flight.forward.x * 6, flight.position.y + flight.forward.y * 6, flight.position.z + flight.forward.z * 6);
    }
  } else {
    const freeCam = world.mode === 'free';
    if (freeCam) free.update(rawDt);
    game.update(dt, game.paused ? 0 : rawDt, time, freeCam);
  }

  const wx = weather.update(dt, fixed ? flight.position : game.player, camera, {
    t: fixed || world.manualT || params.has('t'),
    storm: fixed || world.manualStorm || params.has('storm'),
  }, flight.wind);
  if (!fixed) game.afterWeather(wx);
  atmo.inCloud = Math.max(puffs.inside(camera.position), deck.inside(camera.position));
  atmo.update(dt);
  renderer.toneMappingExposure = atmo.p.exposure;
  sea.update(dt, camera);
  puffs.update(dt, camera);
  deck.update(dt);
  // Streams glow brighter in the storm: they are the safe paths through it.
  airfx.update(time, 0.6 + atmo.t * 1.2 + atmo.storm * 0.5, (0.6 + atmo.t * 1.2) * (1 - atmo.storm * 0.8));
  world3d.update(dt, time);
  lights.update(fixed ? flight.position : game.player);
  game.updateHud(rawDt);
  post.render(dt);
  if (debug) debug.update(rawDt, camera, flight);
  input.endFrame();

  if (++frames === 3) {
    document.getElementById('fade').style.opacity = '0';
    setTimeout(() => world.resolveReady?.(), 1800); // after the fade-in, so shots never catch it
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
