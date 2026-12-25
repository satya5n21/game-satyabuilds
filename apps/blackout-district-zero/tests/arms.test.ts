import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { BufferGeometry, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import { ArmsRig, type HoldSpec, SIZE, clearance, mixGrip, moveGrip } from '../src/render/arms.ts';
import { HOLDS } from '../src/render/weapons.ts';

const read = (n: string): Buffer => readFileSync(new URL(`../public/assets/${n}`, import.meta.url)), raw = read('hands.bin');
const rig = new ArmsRig(JSON.parse(read('hands.json').toString()), raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length) as ArrayBuffer, new BufferGeometry(), new MeshBasicMaterial()), shape = rig.shape;
const every: [name: string, hold: HoldSpec, left: boolean][] = Object.entries(HOLDS).flatMap(([id, h]) => Object.entries(h).map(([k, v]): [string, HoldSpec, boolean] => [`${id} ${k}`, v, k !== 'right']));
const flip = (v: Vector3, left: boolean): Vector3 => { const o = v.clone(); if (left) o.x *= -1; return o; };
/** Joints of one finger in the space of the thing held. */
function joints(h: HoldSpec, left: boolean, i: number): Vector3[] {
  const g = shape.solve(h, left), q = g.quat.clone(); if (left) q.set(q.x, -q.y, -q.z, q.w);
  const wrist = flip(g.pos, left).sub(new Vector3(0.03, 0.122, 0.004).multiplyScalar(SIZE).applyQuaternion(q)); return shape.finger(i, g.bends).points.map((p) => flip(p.applyQuaternion(q).add(wrist), left));
}

test('fingers close around what they hold without going into it', () => {
  for (const [name, h, left] of every) {
    let touching = 0;
    for (let i = h.trigger ? 1 : 0; i < 4; i++) {
      const p = joints(h, left, i); let near = Infinity; for (let k = 0; k < 3; k++) for (const u of [0.3, 0.6, 0.9]) near = Math.min(near, clearance(new Vector3().lerpVectors(p[k], p[k + 1], u), h.around));
      assert.ok(near > 0.006, `${name}: the bone of finger ${i} is ${(near * 1000).toFixed(1)} mm from the surface`); if (near < 0.02) touching++;
    }
    assert.ok(touching >= 2, `${name}: only ${touching} fingers touch`);
  }
});

test('the index finger reaches every trigger', () => {
  for (const [name, h, left] of every) if (h.trigger) { const p = joints(h, left, 0), d = p[2].clone().lerp(p[3], 0.6).distanceTo(new Vector3(...h.trigger)); assert.ok(d < 0.02, `${name}: ${(d * 1000).toFixed(0)} mm away`); }
});

test('a left hand is a right hand in the mirror', () => {
  const h = HOLDS.ar6!.mag!, m: HoldSpec = { ...h, at: [-h.at[0], h.at[1], h.at[2]], palm: [-h.palm[0], h.palm[1], h.palm[2]], fingers: [-h.fingers[0], h.fingers[1], h.fingers[2]] }, a = shape.solve(h, true), b = shape.solve(m, false);
  assert.ok(flip(a.pos, true).distanceTo(b.pos) < 1e-9); a.bends.forEach((v, i) => assert.ok(Math.abs(v - b.bends[i]) < 1e-9));
});

test('arms keep their length wherever the hand goes, and a moved grip moves rigidly', () => {
  const g = shape.solve(HOLDS.ar6!.left, true);
  for (const at of [[0, 0, -0.4], [-0.3, -0.5, -0.1], [0.2, 0.1, -0.7], [-0.19, -0.27, 0]] as const) for (const left of [true, false]) {
    const { elbow, wrist } = rig.place(left, moveGrip(g, new Vector3(...at), new Quaternion())); assert.ok(Math.abs(elbow.distanceTo(wrist) - 0.2965 * SIZE) < 1e-6); assert.ok([elbow, wrist].every((v) => v.toArray().every(Number.isFinite)));
  }
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 1), moved = moveGrip(g, new Vector3(1, 2, 3), turn); assert.ok(moved.pos.distanceTo(g.pos.clone().applyQuaternion(turn).add(new Vector3(1, 2, 3))) < 1e-9);
  const half = mixGrip(g, moved, 0); assert.ok(half.pos.distanceTo(g.pos) < 1e-9); half.bends.forEach((v, i) => assert.ok(Math.abs(v - g.bends[i]) < 1e-9));
});
