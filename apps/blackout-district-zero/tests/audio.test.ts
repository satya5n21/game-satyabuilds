import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LINES, RATE, buildBank } from '../src/audio/synth.ts';
import { SURFACES } from '../src/data/surfaces.ts';

const bank = buildBank();
const rms = (s: Float32Array, to = s.length): number => Math.sqrt(s.subarray(0, to).reduce((n, v) => n + v * v, 0) / to);
/** Share of energy in fast changes: a rough measure of brightness. */
const bright = (s: Float32Array): number => { let d = 0, e = 0; for (let i = 1; i < s.length; i++) { d += (s[i] - s[i - 1]) ** 2; e += s[i] ** 2; } return d / e; };

test('every sound is finite, audible and never clips', () => {
  for (const [key, takes] of bank) for (const s of takes) {
    let peak = 0;
    for (const v of s) { assert.ok(Number.isFinite(v), key); peak = Math.max(peak, Math.abs(v)); }
    assert.ok(peak > 0.08 && peak <= 1, `${key} peaks at ${peak.toFixed(2)}`);
    assert.ok(Math.abs(s[s.length - 1]) < 0.03 || ['wind', 'hum', 'rain', 'plant'].includes(key), `${key} ends with a click`);
  }
});

test('the four weapons sound different', () => {
  const [ar, smg, shotgun, pistol] = ['ar6', 'vesk9', 'brack12', 'tarnp9'].map((id) => bank.get(`shot:${id}`)![0]);
  assert.ok(shotgun.length > ar.length && ar.length > pistol.length && pistol.length > smg.length);
  assert.ok(bright(shotgun) < bright(ar) && bright(ar) < bright(smg), `${[shotgun, ar, pistol, smg].map((s) => bright(s).toFixed(3))}`);
  assert.ok(rms(shotgun, RATE * 0.2) > rms(smg, RATE * 0.2));
});

test('every surface, hole and callout has a sound', () => {
  for (const s of Object.values(SURFACES)) assert.ok(bank.has(`step:${s.step}`) && bank.has(`impact:${s.hole}`));
  for (const l of Object.keys(LINES)) assert.ok(bank.has(`voice:${l}`));
});
