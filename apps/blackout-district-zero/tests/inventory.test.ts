import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Rng } from '../src/core/rng.ts';
import { ITEM_IDS, ITEMS, SLOTS } from '../src/data/items.ts';
import { Carry, Grid, type Item, def, issuedKit, loadRounds, makeItem, move, packCarry, send, sizeOf, split, unload, unpackCarry, unpackItem, valueOf } from '../src/sim/inventory.ts';

const sound = (g: Grid): void => {
  const cells = new Set<number>();
  for (const i of g.items) {
    const [w, h] = sizeOf(i);
    assert.ok(i.n >= 1 && i.n <= def(i).stack, `${i.id} stack ${i.n}`);
    for (let y = i.y; y < i.y + h; y++) for (let x = i.x; x < i.x + w; x++) { assert.ok(x < g.w && y < g.h && x >= 0 && y >= 0, `${i.id} sticks out`); assert.ok(!cells.has(y * 100 + x), `${i.id} overlaps`); cells.add(y * 100 + x); }
    if (i.box) sound(i.box);
  }
};

test('items stack, rotate and never overlap', () => {
  const g = new Grid(5, 4), r = makeItem('ar6');
  assert.ok(g.add(r) && r.x === 0 && !r.rot);
  assert.ok(g.add(makeItem('9mm', 40)) && g.add(makeItem('9mm', 40)));
  assert.deepEqual(g.items.filter((i) => i.id === '9mm').map((i) => i.n), [60, 20]);
  assert.equal(new Grid(2, 5).find(makeItem('ar6'))?.rot, true, 'turns when it only fits upright');
  assert.equal(new Grid(4, 4).find(makeItem('ar6')), null);
  sound(g);
});

test('slots take only what belongs there, and swapping never loses anything', () => {
  const c = new Carry(), stash = new Grid(10, 10, 'fixed'), a = makeItem('ar6'), b = makeItem('vesk9'), p = makeItem('tarnp9');
  for (const i of [a, b, p]) stash.add(i);
  assert.match(move(c, p, stash, { slot: 'primary1' })!, /Does not go/);
  assert.equal(move(c, a, stash, { slot: 'primary1' }), null);
  assert.equal(move(c, b, stash, { slot: 'primary1' }), null);
  assert.ok(c.slots.primary1 === b && stash.has(a) && !stash.has(b));
  assert.equal(move(c, a, stash, { grid: c.pockets, x: 0, y: 0, rot: false }), 'Too big for pouches');
  sound(stash);
});

test('bags cannot hold themselves, and packed bags only go into the stash', () => {
  const c = new Carry(), bag = makeItem('fieldPack'), stash = new Grid(10, 10, 'fixed'), small = makeItem('dayPack');
  c.slots.backpack = bag;
  assert.equal(move(c, bag, 'backpack', { grid: bag.box!, x: 0, y: 0, rot: false }), 'Cannot hold itself');
  stash.add(small); assert.equal(send(c, small, stash, [bag.box!]), null);
  small.box!.add(makeItem('watch'));
  bag.box!.remove(small); stash.add(small);
  assert.equal(move(c, small, stash, { grid: bag.box!, x: 0, y: 0, rot: false }), 'Empty it first');
  assert.equal(send(c, bag, 'backpack', [stash]), null, 'a packed bag may be stored');
});

test('rounds go into matching magazines only, by hand or by dropping them on one', () => {
  const m = makeItem('mag:vesk9'), c = new Carry(), s = makeItem('9mm', 50);
  m.mag!.rounds = 0; c.pockets.add(m); c.pockets.add(s);
  assert.equal(loadRounds(makeItem('5.6mm', 10), m.mag!), 0);
  assert.equal(move(c, s, c.pockets, { grid: c.pockets, x: m.x, y: m.y, rot: false }), null);
  assert.deepEqual([m.mag!.rounds, s.n], [32, 18]);
  assert.equal(split(s, c.pockets), null);
  assert.equal(c.count('9mm'), 18);
});

test('unloading a weapon gives back every round', () => {
  for (const id of ['ar6', 'brack12'] as const) {
    const w = makeItem(id), g = new Grid(8, 8);
    const rounds = (w.weapon!.mag?.rounds ?? w.weapon!.tube) + 1;
    assert.equal(unload(w, (i) => g.add(i)), null);
    if (w.weapon!.chambered) unload(w, (i) => g.add(i));
    assert.equal(g.items.reduce((n, i) => n + (i.mag ? i.mag.rounds : i.n), 0), rounds);
    assert.ok(!w.weapon!.chambered);
  }
});

test('ten thousand random moves keep every grid sound and lose nothing', () => {
  const r = new Rng(5), c = new Carry(), stash = new Grid(10, 30, 'fixed');
  c.slots.backpack = makeItem('fieldPack'); c.slots.rig = makeItem('assaultRig');
  for (const id of ITEM_IDS) { const it = makeItem(id, ITEMS[id].stack); stash.add(it); }
  const total = (): number => { let v = 0; const walk = (i: Item): void => { v += i.n * (ITEMS[i.id].kind === 'ammo' ? 1 : 1000) + (i.mag?.rounds ?? 0); i.box?.items.forEach(walk); }; stash.items.forEach(walk); c.pockets.items.forEach(walk); for (const s of SLOTS) if (c.slots[s.id]) walk(c.slots[s.id]!); return v; };
  const before = total();
  let moved = 0;
  for (let k = 0; k < 10000; k++) {
    const grids = [stash, ...c.grids()], from = r.chance(0.2) ? r.pick(SLOTS).id : r.pick(grids), it = from instanceof Grid ? (from.items.length ? r.pick(from.items) : null) : c.slots[from];
    if (!it) continue;
    const g = r.pick(grids), why = r.chance(0.25) ? move(c, it, from, { slot: r.pick(SLOTS).id }) : r.chance(0.2) ? send(c, it, from, [g]) : move(c, it, from, { grid: g, x: r.int(0, g.w), y: r.int(0, g.h), rot: r.chance(0.5) });
    if (!why) moved++;
    if (k % 50 === 0) { grids.forEach(sound); assert.equal(total(), before, `something was lost or made at move ${k}`); }
  }
  assert.ok(moved > 1500, `only ${moved} moves worked`);
});

test('a loadout survives saving, and damaged entries are repaired or left out', () => {
  const c = new Carry(); issuedKit(c);
  c.slots.backpack = makeItem('fieldPack'); c.slots.primary1 = makeItem('ar6'); c.slots.primary1.weapon!.mag!.rounds = 7; c.slots.armour = makeItem('patrolVest'); c.slots.armour.wear = 33;
  c.slots.backpack.box!.add(makeItem('laptop'));
  const again = unpackCarry(JSON.parse(JSON.stringify(packCarry(c))));
  assert.deepEqual(packCarry(again), packCarry(c));
  assert.equal(unpackItem({ id: 'nonsense', x: 0, y: 0 }), null);
  assert.equal(unpackItem({ id: 'mag:ar6', m: 9999, x: 0, y: 0 })!.mag!.rounds, 30);
  assert.equal(valueOf(c.slots.sidearm!), 0, 'issued kit is worth nothing');
});
