import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { type ClipFile, MARK, cutClips } from '../src/audio/recorded.ts';
import { RATE, buildBank } from '../src/audio/synth.ts';

const file = JSON.parse(readFileSync('public/assets/sounds.json', 'utf8')) as ClipFile;

test('every recorded sound replaces one the game plays', () => {
  const bank = buildBank(); for (const k of Object.keys(file.clips)) assert.ok(bank.has(k), k);
  for (const w of ['ar6', 'vesk9', 'brack12', 'tarnp9']) for (const k of ['shot', 'tailOut', 'far']) assert.ok(file.clips[`${k}:${w}`].length > 1, `${k}:${w} needs several takes`);
  assert.ok(!('siren' in file.clips), 'the user kept the generated alarm');
});

test('clips are found wherever the decoder puts the start', () => {
  const small: ClipFile = { length: 0, clips: { a: [[1000, 3, 2]] } };
  for (const late of [0, 1105]) { const all = new Float32Array(20000); all[MARK + late] = 0.9; all.set([0.1, 0.2, 0.3], MARK + late + 1000); assert.deepEqual([...cutClips(small, all).get('a')![0]].map((v) => Number(v.toFixed(3))), [0.2, 0.4, 0.6]); }
  assert.throws(() => cutClips(small, new Float32Array(900).fill(0.5)), /too short/);
});

test('clips do not overlap and fit the file', () => {
  const all = Object.values(file.clips).flat().sort((a, b) => a[0] - b[0]); let end = 0;
  for (const [from, length, gain] of all) { assert.ok(from > end && gain > 0 && length > RATE * 0.05); end = from + length; }
  assert.ok(MARK + end <= file.length);
});
