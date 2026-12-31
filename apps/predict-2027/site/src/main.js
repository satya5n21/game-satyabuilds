import { makeLayout, launch, step, coffinsFor, colCentre, COLS, COFFIN } from './physics.js';
import { FATES, MISSES, appealLine, cleanName } from './words.js';
import { makeEffects } from './effects.js';
import { audio } from './audio.js';
import { makePaper } from './paper.js';

const $ = (id) => document.getElementById(id);
const view = $('view'), g = view.getContext('2d');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const INK = '#14123a', TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ARTS = ['background', 'slingshot', 'nervous', 'flying', 'dizzy', 'coffin', ...FATES.filter((f) => f.id !== 'dead').map((f) => f.id), ...[0, 1, 2, 3, 4, 5, 6].map((i) => `crowd${i}`)];
const art = {}, fx = makeEffects();
fx.onBoom = (s) => audio.boom(s);

let L, scale = 1, time = 0, phase = 'loading', phaseT = 0, slow = 1, shake = 0;
let mode = 'official';           // official | appeal | friend
let pull = { x: 0, y: 0 }, dragFrom = null, ball = null, reachAmount = [0, 0, 0, 0, 0, 0, 0], pokes = 0;
let result = null, friendName = '', thrower = '', skipReady = false;

// ---- Saved on this device only -------------------------------------------------
const KEY = 'predict-2027';
let me = null;
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && cleanName(s.name) && FATES[s.fate]?.papers[s.headline]) me = { name: cleanName(s.name), fate: s.fate, headline: s.headline, appeals: Math.max(0, s.appeals | 0) }; } catch { /* first visit, or storage blocked */ }
const save = () => { try { me ? localStorage.setItem(KEY, JSON.stringify(me)) : localStorage.removeItem(KEY); } catch { /* still playable */ } };

// ---- Links --------------------------------------------------------------------
// Names travel after the # so they are never sent to the server.
const baseUrl = () => location.origin + location.pathname;
const linkFor = (to, from, fate, headline) => `${baseUrl()}#${new URLSearchParams({ to, from, f: fate, h: headline })}`;
function readLink() {
  const q = new URLSearchParams(location.hash.slice(1)), to = cleanName(q.get('to')), from = cleanName(q.get('from')), fate = Number(q.get('f')), headline = Number(q.get('h'));
  return to && from && q.has('f') && FATES[fate]?.papers[headline] ? { to, from, fate, headline } : null;
}

// ---- Screens ------------------------------------------------------------------
const setPhase = (p) => { phase = p; phaseT = 0; };
const say = (t) => { $('say').textContent = t; $('say').classList.remove('low'); };
const hint = (t) => { $('hint').textContent = t; $('hint').hidden = !t; };

let formFor = 'me';
function showForm(who) {
  formFor = who; setPhase('title'); $('result').hidden = true; $('start').hidden = false; hint(''); say(''); fx.clear(); ball = null; mode = 'official';
  $('nameError').textContent = '';
  const mine = who === 'me';
  $('startText').textContent = mine ? 'You get one throw. Whatever you land in is your year.' : 'Pick a friend. You throw, they live with it.';
  $('nameLabel').textContent = mine ? 'Your name' : "Friend's name"; $('startGo').textContent = mine ? 'See my future' : 'Throw them';
  $('name').value = ''; $('startBack').hidden = mine || !me;
  if (matchMedia('(pointer: fine)').matches) $('name').focus();
}
function aim(newMode) {
  mode = newMode; ball = null; result = null; pull = { x: 0, y: 0 }; dragFrom = null; pokes = 0; fx.clear(); say('');
  $('start').hidden = true; $('result').hidden = true; setPhase('aim'); audio.song('aim'); view.focus({ preventScroll: true });
  hint(mode === 'official' ? `${me.name}, this throw counts. Pull back and let go.` : mode === 'appeal' ? `Appeal ${me.appeals + 1}. The coffin has been warned.` : `Pull back and throw ${friendName} into 2027.`);
}
const appealNo = () => (mode === 'appeal' ? me.appeals + 1 : 0);

function release() {
  const p = Math.hypot(pull.x, pull.y);
  if (p < L.maxPull * 0.18) { pull = { x: 0, y: 0 }; return; }
  ball = launch(L, pull, { appeal: appealNo() }); ball.spin = 0; ball.trail = [];
  pull = { x: 0, y: 0 }; hint(''); say(''); setPhase('fly'); audio.song(null); audio.twang(); audio.screamStart();
}

function landed() {
  audio.screamStop(); setPhase('silence'); shake = calm ? 0 : 10; say('');
  const coffin = ball.coffins.includes(ball.col), fate = coffin ? COFFIN : ball.col, headline = Math.random() * FATES[fate].papers.length | 0;
  coffin ? audio.gulp() : audio.thud();
  if (mode === 'official') { me.fate = fate; me.headline = headline; me.appeals = 0; save(); }
  if (mode === 'appeal') { me.appeals++; save(); }
  result = mode === 'friend' ? { name: friendName, fate, headline, tried: fate } : { name: me.name, fate: me.fate, headline: me.headline, tried: fate };
  result.paper = buildPaper(result, mode === 'friend' ? thrower : '');
}
function buildPaper(r, from) {
  const f = FATES[r.fate], n = me && !from ? me.appeals : 0;
  const late = from ? `Thrown into the future by ${from}` : n ? `Appeals denied: ${n}` : 'Decided in one throw. No refunds.';
  return makePaper({ art, name: r.name, fate: f, papers: f.papers, headline: r.headline, stamp: from ? `RESULT: ${f.verdict}` : `OFFICIAL FATE: ${f.verdict}`, late, credit: 'What is your 2027?' });
}
function celebrate() {
  const f = FATES[result.tried], dead = f.id === 'dead';
  setPhase('party'); audio.cheer(); audio.song(dead ? 'dance' : 'party'); audio.say(f.id, 0.5);
  fx.rate = dead ? 3 : 2.2; fx.big = dead; fx.party(L, dead ? 220 : 150); if (!calm) shake = 12;
  for (let i = 0; i < (dead ? 4 : 3); i++) fx.burst(L.W * (0.2 + i * 0.22), L.H * (0.14 + (i % 2) * 0.12), 1.5);
  if (dead) fx.spell(result.name.toUpperCase(), L);
  const who = mode === 'friend' ? result.name : 'You';
  const verb = { rich: ['are', 'is', 'rich'], love: ['find', 'finds', 'true love'], famous: ['are', 'is', 'famous'], dead: ['die', 'dies', ''], married: ['get', 'gets', 'married'], baby: ['have', 'has', 'a baby'], travel: ['travel', 'travels', 'the world'] }[f.id];
  say(`Congratulations! ${who} ${verb[mode === 'friend' ? 1 : 0]} ${verb[2] ? `${verb[2]} ` : ''}in 2027!`);
  $('say').classList.toggle('low', dead);
}
async function showPaper(r, incoming) {
  setPhase('paper'); say(''); hint(''); fx.rate = 0.8; fx.big = false;
  const token = r, p = await r.paper; if (result !== token) return;
  r.canvas = p.canvas; const img = $('paper'); img.src = p.canvas.toDataURL('image/jpeg', 0.9); img.alt = p.alt;
  const friend = incoming || mode === 'friend';
  $('verdict').textContent = incoming ? `${incoming.from} threw you into 2027.` : friend ? `${r.name} should probably know about this.` : mode === 'appeal' ? appealLine(me.appeals) : r.back ? 'Your official 2027. Fate does not do refunds.' : 'This is now your official 2027.';
  if (mode === 'appeal' && !incoming) audio.say('denied', 0.7);
  $('share').textContent = incoming ? `Throw ${incoming.from} back` : friend ? `Send it to ${r.name}` : 'Share front page';
  $('again').textContent = incoming ? 'Throw my own 2027' : friend ? 'Throw someone else' : 'Appeal this fate';
  $('friend').textContent = friend ? 'Save image' : 'Throw a friend';
  $('other').textContent = friend ? (me ? 'Back to my fate' : 'Get my own fate') : 'New player'; $('other').hidden = Boolean(incoming);
  $('shareNote').textContent = ''; $('result').hidden = false; $('start').hidden = true; $('share').focus({ preventScroll: true });
}
function showMine(newMode = 'official') { mode = newMode; result = { name: me.name, fate: me.fate, headline: me.headline, tried: me.fate, back: true }; result.paper = buildPaper(result, ''); ball = null; return showPaper(result); }

// ---- Sharing ------------------------------------------------------------------
const toBlob = (c) => new Promise((done) => c.toBlob(done, 'image/png'));
async function download() {
  const a = document.createElement('a'); a.href = URL.createObjectURL(await toBlob(result.canvas)); a.download = `2027-${result.name.replace(/[^\p{L}\p{N}]+/gu, '-')}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function share() {
  const f = FATES[result.fate], friend = mode === 'friend';
  const url = friend ? linkFor(result.name, thrower, result.fate, result.headline) : baseUrl();
  const text = friend ? `${result.name}, I threw you into 2027. Result: ${f.verdict}. Throw me back:` : `My official 2027: ${f.verdict}. ${me.appeals ? `Appeals denied: ${me.appeals}. ` : ''}What's yours?`;
  const file = new File([await toBlob(result.canvas)], 'my-2027.png', { type: 'image/png' });
  if (matchMedia('(pointer: coarse)').matches && navigator.share) {
    const data = navigator.canShare?.({ files: [file] }) ? { text: `${text} ${url}`, files: [file] } : { text, url };
    try { await navigator.share(data); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  let copied = true; try { await navigator.clipboard.writeText(`${text} ${url}`); } catch { copied = false; }
  if (!friend) await download();
  $('shareNote').textContent = copied ? (friend ? 'Link copied. Paste it to them.' : 'Image saved and text copied.') : friend ? url : 'Image saved.';
}

let incoming = readLink();
$('share').onclick = () => { audio.unlock(); if (incoming) { thrower = incoming.to; friendName = incoming.from; endIncoming(); aim('friend'); } else share(); };
$('again').onclick = () => {
  audio.unlock();
  if (incoming) { const n = incoming.to; endIncoming(); if (me) showMine(); else { showForm('me'); $('name').value = n; } } else if (mode === 'friend') showForm('friend'); else aim('appeal');
};
$('friend').onclick = () => { audio.unlock(); if (incoming || mode === 'friend') download(); else { thrower = me.name; showForm('friend'); } };
$('other').onclick = () => { if (mode === 'friend' && me) showMine(); else { if (mode !== 'friend') { me = null; save(); } showForm('me'); } };
$('startBack').onclick = () => showMine();
$('start').onsubmit = (e) => {
  e.preventDefault(); audio.unlock(); const n = cleanName($('name').value);
  if (!n) { $('nameError').textContent = formFor === 'me' ? 'Fate needs a name first.' : 'Type the name of your friend first.'; $('name').focus(); return; }
  $('name').blur();
  if (formFor === 'me') { me = { name: n, fate: 0, headline: 0, appeals: 0 }; aim('official'); } else { friendName = n; thrower ||= me?.name ?? 'A friend'; aim('friend'); }
};
function endIncoming() { incoming = null; history.replaceState(null, '', location.pathname + location.search); }
const soundLabel = () => { $('sound').textContent = audio.muted ? 'Sound off' : 'Sound on'; $('sound').setAttribute('aria-pressed', String(!audio.muted)); };
$('sound').onclick = () => { audio.unlock(); audio.setMuted(!audio.muted); soundLabel(); }; soundLabel();

// ---- Input --------------------------------------------------------------------
function setPull(x, y) { const d = Math.hypot(x, y), m = Math.min(1, L.maxPull / (d || 1)); const old = Math.hypot(pull.x, pull.y); pull = { x: Math.min(x * m, L.maxPull * 0.25), y: y * m }; const now = Math.hypot(pull.x, pull.y); if (Math.abs(now - old) > 1.5) audio.creak(now / L.maxPull); }
view.onpointerdown = (e) => {
  audio.unlock();
  if (phase === 'party' && skipReady) { showPaper(result); return; }
  if (phase !== 'aim' || dragFrom) return;
  dragFrom = { id: e.pointerId, x: e.clientX, y: e.clientY }; view.setPointerCapture(e.pointerId); view.classList.add('pulling');
};
// On a phone the slingshot sits near the edge, so a short swipe anywhere counts as a long pull.
view.onpointermove = (e) => { if (dragFrom?.id === e.pointerId) { const k = L.portrait ? 1 : 1.15; setPull((e.clientX - dragFrom.x) / scale * k, (e.clientY - dragFrom.y) / scale * k); } };
view.onpointerup = (e) => { if (dragFrom?.id !== e.pointerId) return; dragFrom = null; view.classList.remove('pulling'); if (phase === 'aim') release(); };
view.onpointercancel = () => { dragFrom = null; pull = { x: 0, y: 0 }; view.classList.remove('pulling'); };
view.onkeydown = (e) => {
  if (phase === 'party' && skipReady && (e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); showPaper(result); return; }
  if (phase !== 'aim') return;
  const d = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[e.code];
  if (d) { e.preventDefault(); audio.unlock(); setPull(pull.x + d[0], pull.y + d[1]); }
  if (e.code === 'Space' && !e.repeat) { e.preventDefault(); audio.unlock(); release(); }
};

// ---- Update -------------------------------------------------------------------
let carry = 0;
function update(dt) {
  time += dt; phaseT += dt; shake = Math.max(0, shake - dt * 30);
  if (phase === 'fly' && ball) {
    const nearTops = ball.mode === 'fly' && ball.vy > 0 && ball.y > L.topY - 230 && ball.x > L.x0 - L.colW;
    slow += ((nearTops ? 0.34 : 1) - slow) * Math.min(1, dt * 14);
    carry = Math.min(carry + dt * slow, 0.1);
    while (carry >= 1 / 240 && ball) {
      carry -= 1 / 240;
      for (const ev of step(L, ball, 1 / 240)) {
        if (ev === 'bonk') { audio.bonk(); ball.spin = -(ball.spin || 4); if (!calm) shake = 6; }
        if (ev === 'thud') audio.thud();
        if (ev === 'teeter') { audio.screamStop(); audio.teeter(); say('Uh oh...'); }
        if (ev === 'drop') { say(''); }
        if (ev === 'landed') landed();
        if (ev === 'missed') { audio.screamStop(); audio.aww(); say(MISSES[pokes++ % MISSES.length]); setPhase('missed'); }
      }
      if (phase !== 'fly') break;
    }
    if (phase === 'fly') { ball.angle = (ball.angle || 0) + clamp(ball.vx / 260, -5, 5) * dt * slow; audio.screamPitch(Math.hypot(ball.vx, ball.vy), slow < 0.7); }
  } else slow = 1;
  if (phase === 'missed' && phaseT > 1.7) { ball = null; say(''); pull = { x: 0, y: 0 }; setPhase('aim'); audio.song('aim'); }
  if (phase === 'silence' && phaseT > 1.05) celebrate();
  if (phase === 'party' && result.tried === COFFIN && phaseT > 2.3 && $('say').textContent) say(''); // Clear the way for the parade
  skipReady = phase === 'party' && phaseT > 1.4;
  if (phase === 'party' && phaseT > (result.tried === COFFIN ? 7.2 : 4.6)) showPaper(result);
  const coffins = ball?.coffins ?? coffinsFor(phase === 'aim' ? appealNo() : 0);
  for (const c of coffins) {
    const near = ball && phase === 'fly' && ball.mode !== 'tube' && Math.abs(ball.x - colCentre(L, c)) < L.colW * 3 && ball.y > L.topY - 480 && (ball.vy >= 0 || ball.mode === 'teeter');
    const want = ball && ball.cheat && near && (ball.pulling === c || ball.mode === 'teeter') ? 1 : 0;
    reachAmount[c] += (want - reachAmount[c]) * Math.min(1, dt * 11);
  }
  if (phase !== 'silence') fx.update(dt, L);
}

// ---- Drawing ------------------------------------------------------------------
function sprite(im, x, y, h, { angle = 0, ax = 0.5, ay = 0.5, sx = 1, sy = 1, flip = false } = {}) {
  const w = im.width * h / im.height; g.save(); g.translate(x, y); g.rotate(angle); g.scale(flip ? -sx : sx, sy); g.drawImage(im, -w * ax, -h * ay, w, h); g.restore();
}
function line(points, width, color) { g.lineCap = g.lineJoin = 'round'; g.strokeStyle = color; g.lineWidth = width; g.beginPath(); points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }

function drawBackground() {
  const im = art.background, horizon = 880 / 1024, s = Math.max(L.W / im.width, L.portrait ? 1.5 : 1.15), hy = L.groundY - 26, top = hy - im.height * horizon * s;
  g.fillStyle = '#1c1e75'; g.fillRect(-20, -20, L.W + 40, L.H + 40); g.fillStyle = '#4c8f2b'; g.fillRect(-20, hy + 60, L.W + 40, L.H);
  g.drawImage(im, (L.W - im.width * s) / 2, top, im.width * s, im.height * s);
  const end = top + im.height * s; // Blend the foot of the picture into plain grass on tall screens
  if (end < L.H) { const f = g.createLinearGradient(0, end - 90, 0, end - 4); f.addColorStop(0, '#4c8f2b00'); f.addColorStop(1, '#4c8f2b'); g.fillStyle = f; g.fillRect(-20, end - 90, L.W + 40, 100); }
}
function drawColumns(front) {
  const coffins = ball?.coffins ?? coffinsFor(phase === 'aim' ? appealNo() : 0);
  for (let c = 0; c < COLS; c++) {
    const x = L.x0 + c * L.colW, coffin = coffins.includes(c), f = coffin ? FATES[COFFIN] : FATES[c], hit = ball && ball.col === c && (phase === 'silence' || phase === 'party');
    if (!front) {
      g.fillStyle = '#14123a70'; g.fillRect(x, L.topY, L.colW, L.tubeH);
      g.globalAlpha = hit ? 0.85 : 0.42; g.fillStyle = f.color; g.fillRect(x, L.topY, L.colW, L.tubeH); g.globalAlpha = 1;
      if (!coffin) {
        const squash = hit && phase === 'silence' ? 0.2 * Math.exp(-phaseT * 6) * Math.cos(phaseT * 30) : 0, bob = phase === 'party' ? Math.abs(Math.sin(time * 9 + c)) * 6 : Math.sin(time * 2 + c * 1.3) * 2;
        const im = art[f.id], h = Math.min(L.colW * 0.86, L.colW * 0.9 * im.height / im.width);
        sprite(im, x + L.colW / 2, L.groundY - 5 - bob, h, { ay: 1, sx: 1 + squash, sy: 1 - squash });
      }
    } else {
      g.fillStyle = '#ffffff1f'; g.fillRect(x + L.colW * 0.12, L.topY + 14, L.colW * 0.07, L.tubeH - 28);
      // Name plate
      const py = L.groundY, ph = L.portrait ? 58 : 46;
      g.fillStyle = f.color; g.strokeStyle = INK; g.lineWidth = 5; g.beginPath(); g.rect(x, py, L.colW, ph); g.fill(); g.stroke();
      g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle';
      const words = L.portrait || f.label.length > 7 ? f.label.split(' ') : [f.label]; let size = L.portrait ? 25 : 26;
      do g.font = `${size}px "Lilita One", sans-serif`; while (words.some((w) => g.measureText(w).width > L.colW - 10) && --size > 10);
      if (words.length > 1) size = Math.min(size, ph * 0.42), g.font = `${size}px "Lilita One", sans-serif`;
      words.forEach((w, i) => g.fillText(w, x + L.colW / 2, py + ph / 2 + (i - (words.length - 1) / 2) * size * 0.98 + 1));
    }
  }
  if (front) for (let i = 0; i <= COLS; i++) {
    const x = L.x0 + i * L.colW, wob = ball?.mode === 'teeter' && ball.tip === i ? Math.sin(time * 30) * 2 : 0;
    line([[x + wob, L.topY], [x, L.groundY]], 13, INK); line([[x + wob, L.topY + 2], [x, L.groundY]], 5, '#ffe2a6');
    g.fillStyle = '#ffc93c'; g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.arc(x + wob, L.topY, 9, 0, TAU); g.fill(); g.stroke();
  }
}
function drawCoffin(c) {
  if (phase === 'party' && ball?.col === c && phaseT > 0.7) return; // It has left with the pallbearers
  const reach = reachAmount[c], x = colCentre(L, c), h = L.colW * 1.42, ate = ball && ball.col === c && (phase === 'silence' || phase === 'party');
  const rise = reach * (L.tubeH - h * 0.62), gulp = ate ? Math.exp(-phaseT * 3) * Math.sin(phaseT * 22) * 0.14 : 0, bob = phase === 'party' ? Math.abs(Math.sin(time * 8)) * 12 : 0;
  const base = L.groundY - 5 - rise - bob, lean = ball && reach > 0.05 ? clamp((ball.x - x) / (L.colW * 5), -0.3, 0.3) * reach : Math.sin(time * 1.6) * 0.03;
  if (rise > 6) { // The spring it was hiding on
    const pts = []; for (let i = 0; i <= 9; i++) pts.push([x + (i % 2 ? 1 : -1) * L.colW * 0.2, L.groundY - (rise + 14) * i / 9]); line(pts, 11, INK); line(pts, 5, '#d5d8ec');
  }
  const im = art.coffin, k = h / im.height, w = im.width * k;
  g.save(); g.translate(x, base); g.rotate(lean); g.scale(1 + gulp, 1 - gulp);
  if (reach > 0.05 && ball) {
    const cos = Math.cos(-lean), sin = Math.sin(-lean), dx = ball.x - x, dy = ball.y - base, bx = dx * cos - dy * sin, by = dx * sin + dy * cos;
    for (const side of [-1, 1]) {
      const sx = side * w * 0.32, sy = -h * 0.42, d = Math.hypot(bx - sx, by - sy) || 1, len = Math.min(d - L.R * 0.6, L.colW * 1.7) * reach, wig = Math.sin(time * 26 + side) * 8;
      const hx = sx + (bx - sx) / d * len + wig, hy = sy + (by - sy) / d * len, mid = [(sx + hx) / 2 + side * 22, (sy + hy) / 2];
      line([[sx, sy], mid, [hx, hy]], 17, INK); line([[sx, sy], mid, [hx, hy]], 8, '#b5652f');
      g.fillStyle = '#fff'; g.strokeStyle = INK; g.lineWidth = 5; g.beginPath(); g.arc(hx, hy, 12, 0, TAU); g.fill(); g.stroke();
    }
  }
  g.drawImage(im, -w / 2, -h, w, h);
  if (reach > 0.12 || (ate && phase === 'silence')) { // Greedy eyes and an open mouth over the innocent face
    const at = (px, py) => [(px - im.width / 2) * k, (py - im.height) * k];
    for (const px of [124, 192]) {
      const [ex, ey] = at(px, 212); g.fillStyle = '#fff'; g.strokeStyle = INK; g.lineWidth = 3.5; g.beginPath(); g.arc(ex, ey, 31 * k, 0, TAU); g.fill(); g.stroke();
      const a = ball ? Math.atan2(ball.y - base - ey, ball.x - x - ex) : 0; g.fillStyle = INK; g.beginPath(); g.arc(ex + Math.cos(a) * 14 * k, ey + Math.sin(a) * 14 * k, 11 * k, 0, TAU); g.fill();
    }
    const [mx, my] = at(158, 284); g.fillStyle = '#5a1420'; g.strokeStyle = INK; g.lineWidth = 4;
    g.beginPath(); g.ellipse(mx, my, 48 * k, (ate ? 10 : 40) * k, 0, 0, TAU); g.fill(); g.stroke();
    if (!ate) { g.fillStyle = '#ff7f8c'; g.beginPath(); g.ellipse(mx, my + 20 * k, 26 * k, 14 * k, 0, 0, TAU); g.fill(); }
  }
  g.restore();
}
function drawSling() {
  const s = L.sling, im = art.slingshot, k = s.h / im.height, px = im.width * k * 0.38, py = s.y - L.R * 0.2, base = py + s.h - 14;
  const held = phase === 'aim' || phase === 'title' || phase === 'paper', p = Math.hypot(pull.x, pull.y) / L.maxPull;
  const snap = phase === 'fly' && phaseT < 0.35 ? Math.sin(phaseT * 60) * 26 * (1 - phaseT / 0.35) : 0;
  const bx = s.x + pull.x + (held ? 0 : snap), by = s.y + pull.y + L.R * 0.35, hold = L.R * 0.8;
  const band = (side) => { const pts = [[s.x + side * px, py + 6], [held ? bx - (pull.x < -5 ? hold * 0.7 : -side * hold) : bx, by]]; const w = 13 - p * 5; line(pts, w + 7, INK); line(pts, w, '#e8364f'); };
  band(1); sprite(im, s.x, base, s.h, { ay: 1 });
  if (held && (phase === 'aim' || p > 0)) {
    const j = p > 0.05 && !calm ? Math.sin(time * 70) * p * 2.4 : 0, sz = L.R * 2.75;
    sprite(art.nervous, s.x + pull.x + j, s.y + pull.y - L.R * 0.25, sz, { angle: pull.x * 0.0016, sx: 1 + p * 0.1, sy: 1 - p * 0.08 });
    if (p > 0.3) for (let i = 0; i < 4; i++) { const q = (time * 1.6 + i / 4) % 1; g.globalAlpha = (1 - q) * p; g.fillStyle = '#7fd1ff'; g.beginPath(); g.ellipse(s.x + pull.x + (i - 1.5) * L.R * 0.8 * (1 + q), s.y + pull.y - L.R - q * 40, 4, 7, 0, 0, TAU); g.fill(); g.globalAlpha = 1; }
  }
  band(-1);
  if (phase === 'aim' && p > 0.18) { // Only the start of the path: the rest is up to fate
    const vx = -pull.x / L.maxPull * L.vmax, vy = -pull.y / L.maxPull * L.vmax;
    for (let i = 1; i <= 7; i++) { const t = i * 0.055; g.globalAlpha = 1 - i / 9; g.fillStyle = '#fff3dc'; g.beginPath(); g.arc(s.x + pull.x + vx * t, s.y + pull.y + vy * t + L.g * t * t / 2, 8 - i * 0.6, 0, TAU); g.fill(); } g.globalAlpha = 1;
  }
  if (phase === 'aim' && !dragFrom && p === 0 && phaseT > 0.8) { // Show the gesture
    const q = (phaseT * 0.7) % 1, e = Math.min(1, q * 1.5), x = s.x - e * L.maxPull * 0.5, y = s.y + e * L.maxPull * 0.45; g.globalAlpha = q > 0.75 ? (1 - q) * 4 : 0.9; g.fillStyle = '#fff'; g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.arc(x, y, 14, 0, TAU); g.fill(); g.stroke(); g.globalAlpha = 1;
  }
}
function drawBall() {
  if (!ball || phase === 'title' || phase === 'paper') return;
  const s = L.R * 2.75;
  if (phase === 'fly' || phase === 'missed') {
    if (ball.y < -L.R) { g.fillStyle = '#ffc93c'; g.strokeStyle = INK; g.lineWidth = 5; g.beginPath(); g.moveTo(ball.x, 12); g.lineTo(ball.x - 20, 44); g.lineTo(ball.x + 20, 44); g.closePath(); g.fill(); g.stroke(); return; }
    if (ball.mode === 'teeter') sprite(art.nervous, ball.x, ball.y + L.R, s, { ay: 0.98, angle: Math.sin(ball.t * 9) * 0.28 + (ball.wait < 0.25 ? ball.side * 0.5 : 0) });
    else if (phase === 'missed') sprite(art.dizzy, ball.x, ball.y + L.R, s * 0.95, { ay: 1 });
    else sprite(art.flying, ball.x, ball.y, s, { angle: ball.angle || 0 });
  } else if (!ball.coffins.includes(ball.col)) sprite(art.dizzy, ball.x, ball.y + L.R * 0.55 - (phase === 'party' ? Math.abs(Math.sin(time * 9)) * 14 : 0), Math.min(s, L.colW * 0.92 * art.dizzy.height / art.dizzy.width), { ay: 1 });
}
function drawCrowd() {
  if (phase !== 'party') return;
  const h = L.portrait ? 225 : 205, up = Math.min(1, phaseT * 3), y = L.H + h * 0.42 + (1 - up) * h, n = Math.ceil(L.W / (h * 0.72));
  for (let i = 0; i <= n; i++) { const im = art[`crowd${(i * 5 + 2) % 6}`]; sprite(im, (i + 0.1) * L.W / n, y - Math.abs(Math.sin(time * 7 + i * 1.7)) * 26, h, { ay: 1, angle: Math.sin(time * 7 + i) * 0.07, flip: i % 3 === 1 }); }
  if (result.tried !== COFFIN) return;
  // The pallbearers carry the coffin across, with its new owner dancing on top
  const ph = L.portrait ? 270 : 300, w = art.crowd6.width * ph / art.crowd6.height, q = clamp((phaseT - 0.7) / 6.2, 0, 1), x = -w * 0.6 + q * (L.W + w * 1.2), beat = Math.abs(Math.sin(time * 6.6)), by = L.H - 14 - beat * 16, len = w * 0.74, cy = by - ph * 0.97 - len * 0.2;
  sprite(phaseT % 1.9 < 0.95 ? art.nervous : art.flying, x + w * 0.02, cy - len * 0.46 - beat * 22, ph * 0.5, { angle: Math.sin(time * 6.6) * 0.3 });
  sprite(art.coffin, x, cy, len, { angle: -Math.PI / 2 + Math.sin(time * 6.6) * 0.05 });
  sprite(art.crowd6, x, by, ph, { ay: 1, angle: Math.sin(time * 6.6) * 0.025 });
}
function draw() {
  g.setTransform(1, 0, 0, 1, 0, 0); const d = view.width / innerWidth * scale; g.setTransform(d, 0, 0, d, 0, 0);
  if (shake > 0) g.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  drawBackground(); fx.drawSky(g);
  const coffins = ball?.coffins ?? coffinsFor(phase === 'aim' ? appealNo() : 0);
  drawColumns(false); for (const c of coffins) if (reachAmount[c] <= 0.05) drawCoffin(c);
  const inside = ball && (ball.mode === 'tube' || ball.mode === 'landed'); if (inside) drawBall();
  drawColumns(true); for (const c of coffins) if (reachAmount[c] > 0.05) drawCoffin(c);
  drawSling(); if (!inside) drawBall(); drawCrowd(); fx.drawConfetti(g);
}

// ---- Start --------------------------------------------------------------------
function resize() {
  const dpr = Math.min(2, devicePixelRatio || 1); view.width = innerWidth * dpr; view.height = innerHeight * dpr;
  const old = L; L = makeLayout(innerWidth, innerHeight); scale = innerWidth / L.W;
  // Turning the phone mid-throw: hand the ball back, or keep a landed one in its column.
  if (old && ball) { if (phase === 'fly' || phase === 'missed') { ball = null; audio.screamStop(); say(''); setPhase('aim'); audio.song('aim'); } else if (ball.col >= 0) { ball.x = colCentre(L, ball.col); ball.y = L.groundY - (ball.y ? L.colW * 0.78 : 0) - L.R * 0.55; } }
  pull = { x: 0, y: 0 }; dragFrom = null;
}
addEventListener('resize', resize); resize();
let last = 0;
function frame(now) { const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now; update(dt); draw(); requestAnimationFrame(frame); }

try {
  await Promise.all([...ARTS.map(async (n) => { const im = new Image(); im.src = `./art/${n}.webp`; await im.decode(); art[n] = im; }), Promise.race([document.fonts.load('40px "Lilita One"'), new Promise((r) => setTimeout(r, 2500))])]);
  if (incoming) { mode = 'friend'; result = { name: incoming.to, fate: incoming.fate, headline: incoming.headline, tried: incoming.fate }; result.paper = buildPaper(result, incoming.from); showPaper(result, incoming); } else if (me) showMine(); else showForm('me');
  requestAnimationFrame(frame);
} catch { hint('The pictures did not load. Check your connection and reload the page.'); }

// Hooks for the automated playtest, only with ?test in the address.
if (new URLSearchParams(location.search).has('test')) {
  window.render_game_to_text = () => JSON.stringify({ phase, mode, me, ball: ball && { x: ball.x, y: ball.y, mode: ball.mode, col: ball.col }, tried: result?.tried, pulling: ball?.pulling ?? -1 });
  window.dropInto = (c) => { ball = launch(L, { x: -100, y: 60 }, { appeal: appealNo() }); Object.assign(ball, { mode: 'tube', col: c, x: colCentre(L, c), y: L.topY, vx: 0, vy: 0 }); hint(''); audio.song(null); setPhase('fly'); };
  window.balanceOn = (tip) => { ball = launch(L, { x: -100, y: 60 }, { appeal: appealNo() }); Object.assign(ball, { x: L.x0 + tip * L.colW + 4, y: L.topY - L.R * 2, vx: 0, vy: 50, steady: true, cheat: 2 }); hint(''); audio.song(null); setPhase('fly'); };
}
