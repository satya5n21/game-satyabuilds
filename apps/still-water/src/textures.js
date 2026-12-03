// Procedural canvas textures, so the game ships without image assets.
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import { mulberry32 } from './rng.js';

// One texture spans one metre: 4 x 4 square tiles with soft grout lines.
export function makeTileTextures(maxAnisotropy) {
  const S = 512;
  const n = 4;
  const ts = S / n;
  const grout = 6;
  const rng = mulberry32(42);

  const color = document.createElement('canvas');
  color.width = color.height = S;
  const c = color.getContext('2d');
  const rough = document.createElement('canvas');
  rough.width = rough.height = S;
  const r = rough.getContext('2d');

  c.fillStyle = '#c4baaa';
  c.fillRect(0, 0, S, S);
  r.fillStyle = 'rgb(235,235,235)';
  r.fillRect(0, 0, S, S);

  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const x0 = x * ts + grout / 2;
      const y0 = y * ts + grout / 2;
      const w = ts - grout;
      const v = 0.93 + rng() * 0.07;
      const warm = rng() * 0.02;
      c.fillStyle = `rgb(${Math.round(255 * v)},${Math.round(253 * (v - warm * 0.5))},${Math.round(248 * (v - warm))})`;
      c.fillRect(x0, y0, w, w);
      // Glaze: a soft sheen toward one corner and a faint darker rim.
      const g = c.createLinearGradient(x0, y0, x0 + w, y0 + w);
      g.addColorStop(0, 'rgba(255,255,255,0.22)');
      g.addColorStop(0.5, 'rgba(255,255,255,0)');
      g.addColorStop(1, 'rgba(120,100,80,0.06)');
      c.fillStyle = g;
      c.fillRect(x0, y0, w, w);
      c.strokeStyle = 'rgba(150,135,115,0.18)';
      c.lineWidth = 2;
      c.strokeRect(x0 + 1, y0 + 1, w - 2, w - 2);

      const rv = Math.round(40 + rng() * 25);
      r.fillStyle = `rgb(${rv},${rv},${rv})`;
      r.fillRect(x0, y0, w, w);
    }
  }

  const map = new CanvasTexture(color);
  map.colorSpace = SRGBColorSpace;
  const roughnessMap = new CanvasTexture(rough);
  for (const t of [map, roughnessMap]) {
    t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = maxAnisotropy;
  }
  return { map, roughnessMap };
}

// Soft round sprite for dust motes and steam.
export function makeSoftDot() {
  const S = 64;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.5)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, S, S);
  return new CanvasTexture(cv);
}

// Two-colour stripes for lounger cushions.
export function makeStripeTexture(a, b) {
  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 8;
  const c = cv.getContext('2d');
  for (let i = 0; i < 8; i++) {
    c.fillStyle = i % 2 ? a : b;
    c.fillRect(i * 8, 0, 8, 8);
  }
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}
