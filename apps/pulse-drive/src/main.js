// Ties it together: the clock, input, HUD, menus and the title-screen demo.

import { AudioEngine } from './audio.js';
import { buildChart, DIFFICULTIES } from './chart.js';
import { Autopilot, Run, STREAK_STEPS } from './run.js';
import { TRACKS, hit, layoutTrack } from './tracks.js';
import { World } from './world.js';

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const { body } = document;

// ---------------------------------------------------------------- saved settings

const STORE = 'pulse-drive';
const saved = (() => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } })();
const settings = {
  volume: 0.8, muted: false, offset: 0,
  calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
  track: TRACKS[0].id, diff: 'drive', best: {}, taught: {},
  ...saved,
};
if (!DIFFICULTIES[settings.diff]) settings.diff = 'drive';
const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch { /* private mode */ } };

// ---------------------------------------------------------------- state

const audio = new AudioEngine(settings);
let world;
try {
  world = new World($('scene'));
} catch (error) {
  $('fatal').textContent = 'Pulse Drive needs WebGL 2, which this browser or device does not offer.';
  $('fatal').hidden = false;
  throw error;
}

let mode = 'title'; // title, loading, play, paused, failing, results
let track = TRACKS.find((t) => t.id === settings.track) ?? TRACKS[0];
let chart;
let run;
let pilot = null; // plays the title demo
let t = 0; // song time as the player hears it
let rate = 1;
let section = null;
let kicks = [];
let kickAt = 0;
let autoAt = 0;
let lastFrame = performance.now();
let hinted = {};
let hintUntil = 0;
let lostText = '';
let lostUntil = 0;
const LEAD_IN = 2.6;

/** Song time at this instant, between frames, so presses are judged when they happen. */
const nowT = () => t + (mode === 'play' ? Math.min(0.05, (performance.now() - lastFrame) / 1000) : 0);
const commit = () => Math.min(0.12, Math.max(0.02, audio.latency + settings.offset / 1000 + 0.02));

function loadChart(diffId) {
  chart = buildChart(track, diffId);
  world.setChart(chart, settings.calm);
  kicks = [];
  for (const s of chart.sections) for (let i = s.start; i < s.end; i++) {
    const v = hit(s.kick, i - s.start);
    if (v) kicks.push([i * chart.stepDur, v]);
  }
  kickAt = autoAt = 0;
  section = null;
}

// ---------------------------------------------------------------- what the run reports

function onEvent(type, e) {
  const demo = mode === 'title';
  if (type === 'note') {
    world.takeNote(e.i);
    audio.note(e.note.midi, e.note.dur, e.note.t, e.note.echo ? 0.5 : 1);
  } else if (type === 'gate') {
    world.openGate(e.i, e.perfect);
    world.wave();
    audio.pulse(e.perfect ? 'perfect' : 'good', e.gate.chord, e.gate.t);
    if (!demo) call(e.perfect ? 'Perfect' : e.off < 0 ? 'Early' : 'Late');
  } else if (type === 'noteMiss') {
    world.missNote(e.note.lane);
    audio.miss();
  } else if (type === 'ribbonMiss') audio.miss();
  else if (type === 'streakLost') {
    // Arrives before the event that caused it, so a gate's own "Missed" replaces this call.
    audio.streakLost();
    call('Streak lost', true);
    lostText = `${e.n} in a row, lost`;
    lostUntil = performance.now() + 1500;
    $('chain').classList.remove('lost');
    void $('chain').offsetWidth;
    $('chain').classList.add('lost');
  } else if (type === 'emptyPulse') {
    world.wave();
    audio.pulse('empty');
  } else if (type === 'stray') {
    audio.pulse('stray');
    call(e.early ? 'Too early' : 'No gate', true);
  } else if (type === 'gateMiss') {
    world.openGate(e.i, null);
    audio.duckMusic(0.25);
    call('Missed', true);
    hurt();
  } else if (type === 'hit') {
    world.breakBlock(e.i, e.lane);
    audio.crash();
    hurt();
  } else if (type === 'ribbonOn') audio.ribbonOn(e.node.midi, e.node.t);
  else if (type === 'ribbonSlide') audio.ribbonSlide(e.node.midi, e.node.t);
  else if (type === 'ribbonOff') audio.ribbonOff();
  else if (type === 'multiplier') {
    $('mult').classList.remove('up');
    void $('mult').offsetWidth;
    $('mult').classList.add('up');
  } else if (type === 'fail') fail();
  else if (type === 'done' && !demo) finish();
}

function hurt() {
  $('hurt').classList.add('on');
  requestAnimationFrame(() => requestAnimationFrame(() => $('hurt').classList.remove('on')));
}

function call(text, bad = false) {
  const el = $('call');
  el.textContent = text;
  el.classList.toggle('bad', bad);
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
}

// ---------------------------------------------------------------- modes

const sheets = [...document.querySelectorAll('.sheet')];
let sheet = 'title';
let sheetBelow = null;

function show(id) {
  sheet = id;
  sheets.forEach((s) => s.classList.toggle('on', s.id === id));
  body.classList.toggle('playing', !id);
  aim();
}

/** Centres the tunnel in whatever part of the screen the open sheet leaves free. */
function aim() {
  const el = sheet && $(sheet);
  const tall = innerWidth <= innerHeight;
  want.x = el && !tall ? Math.max(0, el.offsetWidth / 2 - 20) : 0;
  want.y = el && tall ? -Math.min(el.offsetHeight, innerHeight * 0.66) / 2 : 0;
}
const want = { x: 0, y: 0 };

function setMenuColours() {
  const m = track.menu;
  root.style.setProperty('--sheet', m.panel);
  root.style.setProperty('--sheet-ink', m.ink);
  root.style.setProperty('--sheet-hot', m.hot);
}

/** The title screen plays itself: the selected song on Drive, flown by the autopilot. */
function startDemo() {
  audio.stop(0.25);
  loadChart('drive');
  run = new Run(chart);
  pilot = new Autopilot(run);
  const from = Math.max(0, chart.sections[track.demoSection].t0 - 1.5);
  for (t = -1; t < from; t += 1 / 40) {
    pilot.step(t);
    run.update(t);
  }
  run.emit = onEvent;
  world.settle(run.lane);
  skipTo(t);
  rate = 1;
  playDemoAudio();
  audio.prepare(track).then(() => {
    playDemoAudio();
    // Then the other songs, so switching is instant. Skipped on phones to save memory.
    if (!touchy()) TRACKS.reduce((queue, tr) => queue.then(() => audio.prepare(tr)), Promise.resolve()).catch(() => {});
  }, () => {});
}

function playDemoAudio() {
  if (mode === 'title' && audio.ready && !audio.source && !document.hidden && audio.prepared(track)) {
    audio.play(track, t + audio.latency, { demo: true, fade: 0.8 });
  }
}

function skipTo(time) {
  kickAt = kicks.findIndex(([k]) => k > time);
  if (kickAt < 0) kickAt = kicks.length;
  autoAt = chart.auto.findIndex((a) => a.t > time);
  if (autoAt < 0) autoAt = chart.auto.length;
}

function toTitle() {
  mode = 'title';
  setMenuColours();
  drawTracks();
  show('title');
  startDemo();
}

async function start() {
  if (mode === 'loading') return;
  audio.unlock();
  const going = track;
  mode = 'loading';
  await warmed;
  if (!audio.prepared(track)) {
    $('play').textContent = 'Mixing the song…';
    $('play').disabled = true;
    try { await audio.prepare(track); } catch (error) { console.warn('No backing track:', error); }
    $('play').textContent = 'Play';
    $('play').disabled = false;
    if (going !== track) return;
  }
  audio.stop(0.15);
  pilot = null;
  loadChart(settings.diff);
  run = new Run(chart, onEvent);
  world.settle(0);
  t = -LEAD_IN;
  rate = 1;
  hinted = {};
  skipTo(t);
  buildHud();
  mode = 'play';
  show(null);
  document.activeElement?.blur();
  audio.play(track, t, { fade: 0.02 });
  if (document.hidden) pause(); // switched away while the song was mixing
}

function pause() {
  if (mode !== 'play') return;
  mode = 'paused';
  audio.stop(0.06);
  held.dir = 0;
  $('pause-line').textContent = `${track.name}, ${Math.max(0, Math.round((t / chart.duration) * 100))}% through.`;
  show('pause');
  $('resume').focus({ preventScroll: true });
}

function resume() {
  if (mode !== 'paused') return;
  audio.unlock();
  // Two beats of run-up. Anything already judged stays judged.
  t = Math.max(-LEAD_IN, t - chart.stepDur * 8);
  run.trail = [{ t: -100, lane: run.lane }];
  run.riding = null;
  run.readyAt = -100;
  skipTo(t);
  mode = 'play';
  show(null);
  document.activeElement?.blur();
  audio.play(track, t, { fade: 0.35 });
}

function fail() {
  mode = 'failing';
  rate = 1;
  audio.tapeStop(1.7);
  world.crash();
}

function finish() {
  mode = 'results';
  audio.stop(1.2);
  const key = `${track.id}:${settings.diff}`;
  const old = settings.best[key];
  const s = run.stats;
  const best = !run.failed && (!old || run.score > old.score);
  if (best) settings.best[key] = { score: run.score, grade: run.grade };
  persist();

  const melody = run.totals.notes + run.totals.ticks ? (s.notes + s.ticks) / (run.totals.notes + run.totals.ticks) : 1;
  $('res-grade').textContent = run.failed ? '' : run.grade;
  $('res-title').textContent = run.failed ? 'The song got away' : s.noteMiss + s.tickMiss + s.gateMiss + s.hits + s.strays === 0 ? 'Flawless' : track.name;
  $('res-sub').textContent = run.failed
    ? `You made it ${Math.round((t / chart.duration) * 100)}% of the way through ${track.name}.`
    : `${chart.diff.name}, ${track.bpm} BPM`;
  $('res-score').textContent = run.score.toLocaleString('en-GB');
  $('res-best').textContent = best ? (old ? 'New best' : 'First clear') : old ? `Best ${old.score.toLocaleString('en-GB')}` : '';
  const rows = [
    ['Melody played', `${Math.floor(melody * 100)}%`],
    ['Gates', `${s.perfect + s.good} of ${run.totals.gates}${s.perfect ? `, ${s.perfect} perfect` : ''}`],
    ['Barriers hit', s.hits],
    ['Longest streak', run.bestStreak],
  ];
  if (s.strays) rows.splice(2, 0, ['Stray pulses', s.strays]);
  $('res-stats').replaceChildren(...rows.map(([k, v]) => {
    const d = document.createElement('div');
    d.innerHTML = '<dt></dt><dd></dd>';
    d.children[0].textContent = k;
    d.children[1].textContent = v;
    return d;
  }));
  const mean = s.offsets.length >= 5 ? Math.round((s.offsets.reduce((a, b) => a + b, 0) / s.offsets.length) * 1000) : 0;
  $('res-timing').hidden = Math.abs(mean) < 18;
  $('res-timing').firstElementChild.textContent = `You pressed ${Math.abs(mean)} ms ${mean > 0 ? 'late' : 'early'} on average.`;
  $('res-shift').onclick = () => {
    settings.offset = Math.max(-150, Math.min(300, Math.round((settings.offset + mean) / 5) * 5));
    persist();
    syncOptions();
    $('res-timing').hidden = true;
  };
  show('results');
  padFrom = performance.now() + 900;
  // Not at once: a player still tapping Space would restart before seeing their score.
  setTimeout(() => {
    if (sheet === 'results') $('results').querySelector('[data-restart]').focus({ preventScroll: true });
  }, 900);
}

// ---------------------------------------------------------------- HUD

const hud = {};
function put(id, value) {
  if (hud[id] === value) return;
  hud[id] = value;
  $(id).textContent = value;
}

function buildHud() {
  $('energy').replaceChildren(...Array.from({ length: 8 }, () => document.createElement('i')));
  $('progress-parts').replaceChildren(...chart.sections.map((s) => {
    const i = document.createElement('i');
    i.style.flexGrow = s.bars;
    i.style.background = s.palette.bar;
    return i;
  }));
  $('song-name').textContent = track.name;
  $('song-diff').textContent = chart.diff.name;
  body.classList.toggle('nofail', chart.diff.noFail);
  body.classList.remove('low');
  hud.cells = -1;
  lostUntil = 0;
}

function drawHud() {
  put('score', run.score.toLocaleString('en-GB'));
  put('mult', `×${run.multiplier}`);
  const lost = performance.now() < lostUntil;
  if (!lost) $('chain').classList.remove('lost');
  put('streak', lost ? lostText : run.streak >= 3 ? `${run.streak} in a row` : '');
  const cells = Math.ceil((run.energy / 100) * 8);
  if (hud.cells !== cells) {
    hud.cells = cells;
    [...$('energy').children].forEach((c, i) => c.classList.toggle('on', i < cells));
    body.classList.toggle('low', !chart.diff.noFail && cells <= 2);
  }
  $('playhead').style.transform = `translateX(${Math.max(0, Math.min(1, t / chart.duration)) * innerWidth}px)`;
}

const padded = () => body.classList.contains('pad');
const touchy = () => body.classList.contains('touch') && !padded();
const HINTS = [
  ['note', () => (padded() ? 'Stick or D-pad to line up with the notes' : touchy() ? 'Tap left or right to line up with the notes' : '← → to line up with the notes'), () => chart.notes[0]?.t],
  ['gate', () => (padded() ? `${padNames.act} as the ring closes` : touchy() ? 'Tap Pulse as the ring closes' : 'Space as the ring closes'), () => chart.gates[0]?.t],
  ['ribbon', () => 'Stay on the ribbon', () => chart.ribbons[0]?.t0],
  ['block', () => 'Stay clear of the barriers', () => chart.rings[0]?.t],
];
/** Explains each thing the first time it comes up, for a player's first two runs. */
function teach() {
  for (const [key, text, when] of HINTS) {
    if (hinted[key] || (settings.taught[key] ?? 0) >= 2) continue;
    const at = when();
    if (at === undefined || t < at - 2.2 || t > at + 0.5 || t < hintUntil) continue;
    hinted[key] = true;
    settings.taught[key] = (settings.taught[key] ?? 0) + 1;
    persist();
    $('hint').textContent = text();
    $('hint').classList.add('show');
    hintUntil = t + 2.6;
  }
  if (hintUntil && (t > hintUntil || t < hintUntil - 3)) {
    $('hint').classList.remove('show');
    hintUntil = 0;
  }
}

// ---------------------------------------------------------------- main loop

let slow = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const real = (now - lastFrame) / 1000;
  const dt = Math.min(0.1, Math.max(0, real));
  lastFrame = now;

  // Trade sharpness for frame rate on machines that struggle.
  if (mode === 'play' && real < 0.2) {
    slow = Math.max(0, slow + (real > 0.024 ? 1 : -1));
    if (slow > 90) {
      world.ease();
      slow = 0;
    }
  }

  const live = mode === 'play' || mode === 'title' || mode === 'loading';
  if (live) {
    t += dt;
    const heard = audio.heard();
    if (heard !== null) {
      // Glide towards the audio clock, which ticks in coarse steps. Jump only if badly out.
      const err = heard - (mode === 'play' ? settings.offset / 1000 : 0) - t;
      t += Math.abs(err) > 0.07 ? err : err * Math.min(1, dt * 5);
    }
    pollPad();
    repeatHeld();
    pilot?.step(t);
    if (mode === 'title' && t > chart.duration - 0.6) startDemo();
    run.update(t, commit());
    const ahead = t + commit() + 0.05;
    while (autoAt < chart.auto.length && chart.auto[autoAt].t < ahead) {
      const a = chart.auto[autoAt++];
      audio.note(a.midi, a.dur, a.t, 0.6);
    }
  } else if (mode === 'failing') {
    rate = Math.max(0, rate - dt / 1.7);
    t += dt * rate;
    if (rate === 0) finish();
  } else {
    pollPad();
  }

  const sec = chart.sectionAt(Math.max(0, t));
  if (sec !== section) {
    section = sec;
    world.setPalette(sec.palette);
    if (sec.drop && mode === 'play') world.punch = 1;
    root.style.setProperty('--lit', sec.palette.light);
  }

  while (kickAt < kicks.length && kicks[kickAt][0] <= t) kickAt++;
  const last = kicks[kickAt - 1];
  const kick = last ? last[1] * Math.exp(-(t - last[0]) * 11) : 0;
  const beatLen = chart.stepDur * 4;
  const beat = Math.exp((-(((t % beatLen) + beatLen) % beatLen) / beatLen) * 4.5);

  const cueLen = Math.max(0.55, beatLen);
  const cues = [];
  for (let i = run.gateAt; i < chart.gates.length && chart.gates[i].t - t < cueLen; i++) {
    if (!run.gateState[i] && chart.gates[i].t >= t) cues.push(1 - (chart.gates[i].t - t) / cueLen);
  }

  for (const k of ['x', 'y']) world.offset[k] += (want[k] - world.offset[k]) * (1 - Math.exp(-dt * 7));
  world.frame(mode === 'paused' ? 0 : dt, {
    t, dist: chart.dist(t), lane: run.lane, kick, beat,
    riding: !!run.riding, calm: settings.calm, surge: section.speed,
    cues, charging: t < run.readyAt,
    visible: mode !== 'failing' && !(mode === 'results' && run.failed),
  });

  if (sheet) root.style.setProperty('--beat', settings.calm || mode === 'paused' ? 0 : beat.toFixed(3));
  if (mode === 'play') {
    drawHud();
    teach();
  }
}

// ---------------------------------------------------------------- input

const held = { dir: 0, next: 0 };
function press(dir) {
  if (mode !== 'play') return;
  run.hop(dir, nowT());
  held.dir = dir;
  held.next = performance.now() + 200;
}
const release = (dir) => { if (held.dir === dir) held.dir = 0; };
function repeatHeld() {
  if (!held.dir || mode !== 'play' || performance.now() < held.next) return;
  run.hop(held.dir, nowT());
  held.next = performance.now() + 105;
}
const pulse = () => { if (mode === 'play') run.pulse(nowT()); };

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const PULSE = new Set(['Space', 'ArrowUp', 'KeyW', 'Enter']);

addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  body.classList.remove('pad');
  const { code } = e;
  if (code === 'KeyM' && !e.repeat) {
    settings.muted = !settings.muted;
    audio.setMuted(settings.muted);
    persist();
    return;
  }
  if (mode === 'play') {
    if (LEFT.has(code) || RIGHT.has(code) || PULSE.has(code)) e.preventDefault();
    if (e.repeat) return;
    if (LEFT.has(code)) press(-1);
    else if (RIGHT.has(code)) press(1);
    else if (PULSE.has(code)) pulse();
    else if (code === 'Escape' || code === 'KeyP') pause();
    else if (code === 'KeyR') start();
    return;
  }
  if (e.repeat) return;
  if (code === 'Escape') {
    if (sheet === 'options') closeOptions();
    else if (mode === 'paused') resume();
    else if (mode === 'results') toTitle();
    return;
  }
  if (code === 'KeyR' && (mode === 'results' || mode === 'paused') && sheet !== 'options') return void start();
  if (mode === 'title' && sheet === 'title') {
    wake();
    const step = { ArrowUp: -1, ArrowDown: 1 }[code];
    const turn = { ArrowLeft: -1, ArrowRight: 1 }[code];
    if (step || turn) {
      e.preventDefault();
      browse(step, turn);
    } else if ((code === 'Enter' || code === 'Space') && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      start();
    }
  }
});
addEventListener('keyup', (e) => {
  if (LEFT.has(e.code)) release(-1);
  if (RIGHT.has(e.code)) release(1);
});

/** Title screen by keys or gamepad: up and down pick the song, left and right the difficulty. */
function browse(step, turn) {
  if (step) pickTrack(TRACKS[(TRACKS.indexOf(track) + step + TRACKS.length) % TRACKS.length]);
  if (!turn) return;
  const ids = Object.keys(DIFFICULTIES);
  const id = ids[Math.min(ids.length - 1, Math.max(0, ids.indexOf(settings.diff) + turn))];
  if (id !== settings.diff) pickDiff(id);
}

// Any first press may turn the sound on, so the title demo gets its music.
function wake() {
  $('pad-sound').hidden = true;
  if (audio.unlock()) audio.ctx.resume().then(playDemoAudio, () => {});
}
addEventListener('pointerdown', (e) => {
  body.classList.remove('pad');
  if (e.pointerType === 'touch') body.classList.add('touch');
  if (mode === 'title') wake();
}, true);
if (matchMedia('(pointer: coarse)').matches) body.classList.add('touch');

for (const zone of document.querySelectorAll('[data-touch]')) {
  const what = zone.dataset.touch;
  const dir = what === 'left' ? -1 : 1;
  zone.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    zone.classList.add('down');
    if (what === 'pulse') pulse();
    else press(dir);
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
    zone.addEventListener(type, () => {
      zone.classList.remove('down');
      if (what !== 'pulse') release(dir);
    });
  }
}
$('scene').addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button === 0) pulse(); });

let padWas = {};
let padId = '';
let padNames = { act: 'A', back: 'B', more: 'Y' };
const padHeld = { dir: null, next: 0 };
let padFrom = 0; // menus ignore A until then

/** What the buttons are called on the pad in use. Positions are the same on all of them. */
function namePad(id) {
  padId = id;
  padNames = /sony|dualshock|dualsense|054c/i.test(id) ? { act: '✕', back: '○', more: '△' }
    : /nintendo|joy-con|pro controller|057e/i.test(id) ? { act: 'B', back: 'A', more: 'X' } : { act: 'A', back: 'B', more: 'Y' };
  for (const el of document.querySelectorAll('[data-pad]')) el.textContent = padNames[el.dataset.pad];
}

function pollPad() {
  const pad = [...(navigator.getGamepads?.() ?? [])].find(Boolean);
  if (!pad) return;
  if (pad.id !== padId) namePad(pad.id);
  const on = (i) => !!pad.buttons[i]?.pressed;
  const is = {
    left: on(14) || pad.axes[0] < -0.5, right: on(15) || pad.axes[0] > 0.5,
    up: on(12) || pad.axes[1] < -0.5, down: on(13) || pad.axes[1] > 0.5,
    pulse: on(0) || on(2) || on(5) || on(7), act: on(0), back: on(1), more: on(3), menu: on(9),
  };
  const down = (k) => is[k] && !padWas[k];
  if (Object.keys(is).some(down)) body.classList.add('pad');
  if (mode === 'play') {
    if (down('left')) press(-1);
    if (down('right')) press(1);
    if (!is.left && padWas.left) release(-1);
    if (!is.right && padWas.right) release(1);
    if (down('pulse')) pulse();
    if (down('menu')) pause();
  } else if (sheet && mode !== 'loading') padMenu(is, down);
  padWas = is;
}

/** Menus by gamepad: up and down move, left and right change, then the button names in padNames. */
function padMenu(is, down) {
  const now = performance.now();
  const fresh = ['up', 'down', 'left', 'right'].find(down);
  if (fresh) [padHeld.dir, padHeld.next] = [fresh, now + 380];
  else if (!is[padHeld.dir]) padHeld.dir = null;
  // Holding repeats, except for songs: loading one can outlast the wait and skip past the next.
  const dir = fresh ?? (sheet !== 'title' && padHeld.dir && now >= padHeld.next ? padHeld.dir : null);
  if (dir && !fresh) padHeld.next = now + 110;
  const step = { up: -1, down: 1 }[dir] ?? 0;
  const turn = { left: -1, right: 1 }[dir] ?? 0;

  if (sheet === 'title') {
    if (step || turn) wake();
    if (step || turn) browse(step, turn);
    else if (down('act') || down('menu')) padStart();
    else if (down('more')) document.querySelector('#title [data-open]').click();
    return;
  }
  const items = [...$(sheet).querySelectorAll('button, input')].filter((el) => el.offsetParent && !el.disabled);
  const at = items.indexOf(document.activeElement);
  const item = items[at];
  if (turn && item?.type === 'range') {
    item.valueAsNumber += turn * (item.dataset.setting === 'volume' ? 0.05 : 5);
    item.dispatchEvent(new Event('input'));
  } else if (step || turn) {
    items[at < 0 ? 0 : (at + (step || turn) + items.length) % items.length].focus();
  } else if (now < padFrom) return;
  else if (down('act')) (item ?? items[0]).click();
  else if (down('back')) (sheet === 'options' ? closeOptions : sheet === 'pause' ? resume : toTitle)();
  else if (down('menu')) (sheet === 'options' ? closeOptions : sheet === 'pause' ? resume : start)();
}

/** Some browsers do not count a gamepad as permission to play sound, so ask for one click if needed. */
let asked = false;
async function padStart() {
  audio.unlock();
  if (!asked && audio.ctx && audio.ctx.state !== 'running') {
    await Promise.race([audio.ctx.resume(), new Promise((r) => setTimeout(r, 250))]);
    if (audio.ctx.state !== 'running') {
      asked = true;
      $('pad-sound').hidden = false;
      return;
    }
  }
  start();
}

addEventListener('blur', () => { held.dir = 0; });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pause();
    if (mode === 'title') audio.stop(0.05);
  } else playDemoAudio();
});
addEventListener('resize', () => { world.resize(); aim(); });
new ResizeObserver(aim).observe($('title'));
addEventListener('contextmenu', (e) => { if (touchy()) e.preventDefault(); });

// ---------------------------------------------------------------- menus

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

function drawTracks() {
  $('tracks').replaceChildren(...TRACKS.map((tr) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = '<b></b><span class="bpm"></span><span></span><span class="best"></span>';
    const [name, bpm, mood, best] = b.children;
    name.textContent = tr.name;
    bpm.textContent = `${tr.bpm} BPM, ${clock(layoutTrack(tr).duration)}`;
    mood.textContent = tr.mood;
    const got = settings.best[`${tr.id}:${settings.diff}`];
    best.textContent = got ? `${got.grade}, ${got.score.toLocaleString('en-GB')}` : '';
    b.setAttribute('aria-pressed', tr === track);
    b.addEventListener('click', () => pickTrack(tr));
    return b;
  }));
  $('diffs').replaceChildren(...Object.values(DIFFICULTIES).map((d) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = d.name;
    b.setAttribute('aria-pressed', d.id === settings.diff);
    b.addEventListener('click', () => pickDiff(d.id));
    return b;
  }));
  $('diff-note').textContent = DIFFICULTIES[settings.diff].blurb;
}

/** Redraws the lists without dropping keyboard focus. */
function redraw() {
  const at = document.activeElement;
  const box = at?.parentElement;
  const i = box ? [...box.children].indexOf(at) : -1;
  drawTracks();
  if (box?.id === 'tracks' || box?.id === 'diffs') box.children[i]?.focus();
}

function pickTrack(tr) {
  if (mode !== 'title' || tr === track) return;
  track = tr;
  settings.track = tr.id;
  persist();
  setMenuColours();
  redraw();
  if (run) startDemo(); // else the view is still warming up, and opens on whichever song is picked
  audio.blip(72);
}

function pickDiff(id) {
  settings.diff = id;
  persist();
  redraw();
  audio.blip({ cruise: 67, drive: 72, overdrive: 76 }[id]);
}

function syncOptions() {
  for (const input of document.querySelectorAll('[data-setting]')) {
    const key = input.dataset.setting;
    if (input.type === 'checkbox') input.checked = settings[key];
    else {
      input.value = settings[key];
      input.nextElementSibling.textContent = key === 'offset' ? `${settings[key]} ms` : `${Math.round(settings[key] * 100)}%`;
    }
  }
}
for (const input of document.querySelectorAll('[data-setting]')) {
  input.addEventListener('input', () => {
    const key = input.dataset.setting;
    settings[key] = input.type === 'checkbox' ? input.checked : Number(input.value);
    if (key === 'volume') {
      settings.muted = false;
      audio.setMuted(false);
      audio.setVolume(settings.volume);
    }
    if (key === 'calm' && run) world.setChart(chart, settings.calm); // a different route through the same song
    persist();
    syncOptions();
  });
}
function closeOptions() {
  show(sheetBelow ?? 'title');
  if (padded() && sheet === 'pause') $('resume').focus({ preventScroll: true });
}
for (const b of document.querySelectorAll('[data-open]')) {
  b.addEventListener('click', () => { sheetBelow = sheet; syncOptions(); show(b.dataset.open); if (padded()) $('options').querySelector('input').focus(); });
}
document.querySelector('[data-close]').addEventListener('click', closeOptions);
for (const b of document.querySelectorAll('[data-restart]')) b.addEventListener('click', start);
for (const b of document.querySelectorAll('[data-quit]')) b.addEventListener('click', toTitle);
$('play').addEventListener('click', start);
$('resume').addEventListener('click', resume);
$('pause-btn').addEventListener('click', pause);

// ---------------------------------------------------------------- go

syncOptions();
setMenuColours();
drawTracks();
show('title');
// The menu works at once; the view behind it opens when its shaders are ready.
const warmed = world.warm(buildChart(track, 'drive'), settings.calm).catch((error) => console.warn('Shaders were not prepared:', error)).then(() => {
  startDemo();
  lastFrame = performance.now();
  requestAnimationFrame(frame);
  $('scene').classList.add('on');
  setTimeout(() => idle(paintNext), 1500);
});
// Paint the other songs' skies while the menu is idle, one at a time.
const idle = window.requestIdleCallback ?? ((f) => setTimeout(f, 200));
const paintNext = () => {
  if (mode === 'title') {
    const next = TRACKS.find((tr) => !world.space.made.has(tr.sky));
    if (!next) return;
    world.space.ready(next.sky);
  }
  setTimeout(() => idle(paintNext), 700);
};
world.offset.x = want.x;
world.offset.y = want.y;

window.__pulsedrive = {
  audio, world, settings,
  get state() { return { mode, t, chart, run, track, section }; },
  /** Hands the ship to the autopilot, or takes it back. */
  autopilot(on = true) { pilot = on ? new Autopilot(run) : null; },
  /** Flies a fresh run to `time` on autopilot and carries on from there. */
  seek(time, keepPilot = true) {
    run = new Run(chart);
    pilot = new Autopilot(run);
    for (t = -1; t < time; t += 1 / 60) {
      pilot.step(t);
      run.update(t);
    }
    run.emit = onEvent;
    world.settle(run.lane);
    skipTo(t);
    audio.play(track, t);
    if (!keepPilot) pilot = null;
  },
  start, STREAK_STEPS,
};
