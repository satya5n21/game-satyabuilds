// Procedural canvas textures, so the game ships with no image assets.
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import { rng } from './rng.js';

function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function grime(ctx, w, h, rand, count, alpha, dark = true) {
  for (let i = 0; i < count; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 2 + rand() * 30;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const c = dark ? '0,0,0' : '255,255,255';
    g.addColorStop(0, `rgba(${c},${alpha * rand()})`);
    g.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

function speckle(ctx, w, h, rand, count, alpha) {
  for (let i = 0; i < count; i++) {
    const v = rand() < 0.5 ? 0 : 255;
    ctx.fillStyle = `rgba(${v},${v},${v},${alpha * rand()})`;
    ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 1 + rand() * 2);
  }
}

function tex(c, repeat = 1) {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  return t;
}

export function floorTexture() {
  const rand = rng(11);
  const [c, ctx] = canvas(512);
  ctx.fillStyle = '#5b5d5a';
  ctx.fillRect(0, 0, 512, 512);
  const n = 4;
  const s = 512 / n;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const v = 80 + Math.floor(rand() * 18);
      ctx.fillStyle = `rgb(${v},${v + 2},${v - 2})`;
      ctx.fillRect(x * s + 2, y * s + 2, s - 4, s - 4);
    }
  }
  speckle(ctx, 512, 512, rand, 6000, 0.25);
  grime(ctx, 512, 512, rand, 60, 0.35);
  ctx.strokeStyle = 'rgba(20,20,20,0.6)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= n; i++) {
    ctx.beginPath(); ctx.moveTo(i * s, 0); ctx.lineTo(i * s, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * s); ctx.lineTo(512, i * s); ctx.stroke();
  }
  return c;
}

export function wallTexture() {
  const rand = rng(23);
  const [c, ctx] = canvas(512);
  ctx.fillStyle = '#9a9a92';
  ctx.fillRect(0, 0, 512, 512);
  // concrete blocks
  ctx.strokeStyle = 'rgba(40,40,36,0.35)';
  ctx.lineWidth = 2;
  for (let row = 0; row < 8; row++) {
    const y = row * 64;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
    const off = row % 2 ? 64 : 0;
    for (let x = off; x < 512; x += 128) {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 64); ctx.stroke();
    }
  }
  speckle(ctx, 512, 512, rand, 5000, 0.2);
  grime(ctx, 512, 512, rand, 40, 0.25);
  // lower band and hazard stripe
  ctx.fillStyle = '#3d4140';
  ctx.fillRect(0, 400, 512, 112);
  ctx.fillStyle = '#c9a227';
  ctx.fillRect(0, 384, 512, 16);
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 384, 512, 16); ctx.clip();
  ctx.fillStyle = '#151515';
  for (let x = -32; x < 540; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 400); ctx.lineTo(x + 16, 384); ctx.lineTo(x + 32, 384); ctx.lineTo(x + 16, 400);
    ctx.fill();
  }
  ctx.restore();
  // drips
  for (let i = 0; i < 18; i++) {
    const x = rand() * 512;
    const len = 30 + rand() * 160;
    const g = ctx.createLinearGradient(0, 0, 0, len);
    g.addColorStop(0, 'rgba(40,30,20,0.35)');
    g.addColorStop(1, 'rgba(40,30,20,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 2 + rand() * 4, len);
  }
  return c;
}

export function ceilingTexture() {
  const rand = rng(5);
  const [c, ctx] = canvas(256);
  ctx.fillStyle = '#4a4c4c';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#5a5c5b';
  ctx.fillRect(4, 4, 120, 120); ctx.fillRect(132, 4, 120, 120);
  ctx.fillRect(4, 132, 120, 120); ctx.fillRect(132, 132, 120, 120);
  speckle(ctx, 256, 256, rand, 3000, 0.3);
  grime(ctx, 256, 256, rand, 20, 0.4);
  return c;
}

export function lockerTexture() {
  const rand = rng(77);
  const [c, ctx] = canvas(128, 256);
  ctx.fillStyle = '#4d5a52';
  ctx.fillRect(0, 0, 128, 256);
  ctx.fillStyle = '#111';
  for (let i = 0; i < 6; i++) ctx.fillRect(24, 22 + i * 9, 80, 4);
  for (let i = 0; i < 6; i++) ctx.fillRect(24, 190 + i * 9, 80, 4);
  ctx.fillStyle = '#a7a9a3';
  ctx.fillRect(100, 118, 8, 26);
  speckle(ctx, 128, 256, rand, 1500, 0.25);
  grime(ctx, 128, 256, rand, 14, 0.4);
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 124, 252);
  return c;
}

/** Wall sign. `style` is 'plate' (printed) or 'scrawl' (hand-written). */
export function signTexture(lines, style = 'plate', accent = '#c9a227') {
  const [c, ctx] = canvas(512, 256);
  const rand = rng(lines.join('').length * 13);
  if (style === 'plate') {
    ctx.fillStyle = '#e6e3d8';
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 512, 44);
    ctx.fillStyle = '#111';
    ctx.font = 'bold 28px "Arial Narrow", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SCP FOUNDATION', 256, 32);
    lines.forEach((line, i) => {
      ctx.font = i === 0 ? 'bold 64px Arial, sans-serif' : 'bold 30px Arial, sans-serif';
      ctx.fillText(line, 256, 118 + (i === 0 ? 0 : 24 + i * 38));
    });
    grime(ctx, 512, 256, rand, 30, 0.35);
  } else {
    ctx.clearRect(0, 0, 512, 256);
    ctx.fillStyle = 'rgba(120,10,8,0.92)';
    ctx.textAlign = 'center';
    lines.forEach((line, i) => {
      ctx.save();
      ctx.translate(256, 90 + i * 80);
      ctx.rotate((rand() - 0.5) * 0.08);
      ctx.font = 'bold 66px "Segoe Print", "Comic Sans MS", cursive';
      ctx.fillText(line, 0, 0);
      ctx.restore();
    });
    for (let i = 0; i < 14; i++) {
      const x = 60 + rand() * 390;
      const len = 10 + rand() * 60;
      ctx.fillRect(x, 100 + rand() * 120, 3, len);
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function glowTexture() {
  const [c, ctx] = canvas(64);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

export function makeTexture(c, repeat = 1) {
  return tex(c, repeat);
}

/** Noise tiles for the film grain overlay, as data URLs. */
export function grainFrames(count = 4) {
  const out = [];
  for (let f = 0; f < count; f++) {
    const [c, ctx] = canvas(256);
    const img = ctx.createImageData(256, 256);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    out.push(c.toDataURL());
  }
  return out;
}
