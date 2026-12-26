import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ACCEPTS, PARTS, PART_IDS, slotsOf, withParts } from '../src/data/attachments.ts';
import { LONG_RELOAD } from '../src/data/balance.ts';
import type { ClientId } from '../src/data/contracts.ts';
import { ITEMS, ITEM_IDS, TRADE } from '../src/data/items.ts';
import { RECIPES, REPAIR, STANDING, STATIONS, STATION_IDS, UNLOCKS } from '../src/data/progress.ts';
import { STORY } from '../src/data/story.ts';
import { CONTAINERS } from '../src/data/loot.ts';
import { WEAPONS, type WeaponId } from '../src/data/weapons.ts';
import { LEVELS } from '../src/levels/index.ts';
import type { ZoneId } from '../src/levels/types.ts';
import { fit, makeWeapon } from '../src/sim/armoury.ts';
import { storyContract, validContract } from '../src/sim/contracts.ts';
import { GameSim } from '../src/sim/game.ts';
import { Carry, def, makeItem, packItem, unpackItem, valueOf, weightOf } from '../src/sim/inventory.ts';
import { idleInput } from '../src/sim/player.ts';
import { Profile } from '../src/sim/profile.ts';

const level = LEVELS.district(), places = level.places!, open = (p: Profile) => places.filter((q) => p.zones().includes(q.zone!));
const fresh = (seed = 1): Profile => Profile.fresh(seed, places.filter((p) => p.zone === 'forest' || p.zone === 'downtown'));
/** Ends the accepted contract without playing it. */
function finish(p: Profile, how: 'complete' | 'died' | 'incomplete' = 'complete') {
  const c = p.contract!; p.deploy('north'); const carry = p.carry;
  return p.settle({ mission: { contract: c, outcome: how === 'died' ? 'died' : 'extracted', primaryDone: () => how === 'complete', goals: () => [], optionalMet: () => c.optional.map(() => false), heads: 0, searched: 2, place: places.find((q) => q.id === c.place)! }, player: { carry }, kills: 3, time: 200 } as unknown as GameSim, open(p));
}

test('every part changes something for the better and something for the worse, and fits a weapon', () => {
  for (const id of PART_IDS) {
    assert.ok(Object.values(ACCEPTS).some((l) => l.includes(id)), id); assert.ok(ITEMS[id].part === id && TRADE.stock.includes(id));
    const host = (Object.keys(ACCEPTS) as WeaponId[]).find((w) => ACCEPTS[w].includes(id))!, a = WEAPONS[host], b = withParts(a, { [PARTS[id].slot]: id });
    assert.notEqual(a, b); assert.ok(b.weight > a.weight && PARTS[id].good && PARTS[id].bad); assert.equal(b.id, a.id);
  }
  assert.ok(slotsOf('tarnp9').length < slotsOf('ar6').length, 'not every weapon accepts everything');
  assert.deepEqual(WEAPONS.ar6.recoil.pattern[0], [0.05, 0.62], 'the weapon table itself never changes');
});

test('fitting, saving and removing parts', () => {
  const w = makeWeapon('brack12'); fit(w, 'tube', 'tubeExt'); assert.equal(w.def.capacity, 8); w.tube = 8;
  assert.deepEqual(fit(w, 'tube', null), { old: 'tubeExt', spare: 2 }); assert.equal(w.tube, 6); assert.equal(w.def, WEAPONS.brack12);
  assert.deepEqual(fit(w, 'muzzle', 'silencer9'), { old: null, spare: 0 }); assert.equal(w.def, WEAPONS.brack12, 'refuses what does not fit');
  const it = makeItem('ar6'), plain = [valueOf(it), weightOf(it)]; fit(it.weapon!, 'muzzle', 'silencer56'); fit(it.weapon!, 'sight', 'scope'); it.weapon!.mag = makeItem('long:ar6').mag!;
  assert.ok(valueOf(it) > plain[0] + 2000 && weightOf(it) > plain[1] + 0.9);
  const back = unpackItem(JSON.parse(JSON.stringify(packItem(it))))!;
  assert.deepEqual(back.weapon!.parts, { muzzle: 'silencer56', sight: 'scope' }); assert.equal(back.weapon!.def, it.weapon!.def); assert.equal(back.weapon!.mag!.rounds, 45);
  const odd = { ...packItem(makeItem('tarnp9')) } as { w: { p: unknown } }; odd.w.p = ['scope', 'nonsense', 'weaponLight', 5]; assert.deepEqual(unpackItem(odd)!.weapon!.parts, { light: 'weaponLight' });
});

test('a suppressed shot is heard from less than half as far', () => {
  const run = (quiet: boolean): number => {
    const c = new Carry(); c.slots.primary1 = makeItem('ar6'); if (quiet) fit(c.slots.primary1.weapon!, 'muzzle', 'silencer56');
    const g = new GameSim(LEVELS.yard(), { seed: 2, enemies: false, carry: c }), press = { ...idleInput(), fire: true, firePressed: true };
    for (let i = 0; i < 120; i++) { g.update(1 / 60, i > 60 ? press : idleInput()); const s = g.events.find((e) => e.type === 'shot'); if (s) { assert.equal(!!(s as { quiet?: boolean }).quiet, quiet); return s.noise!; } g.events = []; }
    throw new Error('no shot');
  };
  assert.ok(run(true) < run(false) * 0.5);
});

test('long magazines hold more and take longer to change', () => {
  const time = (long: boolean): [number, number] => {
    const c = new Carry(); c.slots.rig = makeItem('assaultRig'); c.slots.primary1 = makeItem('ar6'); c.slots.primary1.weapon!.mag!.rounds = 3; c.stow(makeItem(long ? 'long:ar6' : 'mag:ar6'));
    const g = new GameSim(LEVELS.yard(), { seed: 2, enemies: false, carry: c }); let t = 0;
    for (let i = 0; i < 60; i++) g.update(1 / 60, idleInput());
    g.update(1 / 60, { ...idleInput(), reload: true }); while (g.player.hands.state === 'reload') { g.update(1 / 60, idleInput()); t += 1 / 60; }
    return [t, g.player.hands.weapon!.mag!.rounds];
  };
  const [a, n] = time(false), [b, m] = time(true); assert.equal(n, 30); assert.equal(m, 45); assert.ok(Math.abs(b / a - LONG_RELOAD) < 0.03, `${a} ${b}`);
});

test('dressings and trauma kits do what they say', () => {
  const c = new Carry(); c.slots.rig = makeItem('assaultRig'); c.slots.sidearm = makeItem('tarnp9'); c.give('dressing', 1); c.give('bandage', 1); c.give('medkit'); c.give('traumaKit');
  const g = new GameSim(LEVELS.yard(), { seed: 2, enemies: false, carry: c }), p = g.player, run = (s: number, i = {}): void => { for (let k = 0; k < s * 60; k++) g.update(1 / 60, { ...idleInput(), ...(k ? {} : i) }); };
  run(1); p.health = 60; p.bleeding = true; run(2, { bandage: true }); assert.ok(!p.bleeding && p.health > 72); assert.equal(c.count('dressing'), 0); assert.equal(c.count('bandage'), 1);
  run(1); p.health = 20; p.bleeding = true; run(6.6, { medkit: true }); assert.ok(p.health > 99 && !p.bleeding); assert.equal(c.count('traumaKit'), 0); assert.equal(c.count('medkit'), 1);
});

test('money cannot be made by buying, repairing, crafting and selling', () => {
  const p = fresh(); p.rep = { halcyon: 500, relief: 500, desk: 500 }; for (const s of STATION_IDS) p.stations[s] = 3;
  for (const id of TRADE.stock) { const it = makeItem(id, TRADE.bundle[id] ?? 1); if (it.mag) it.mag.rounds = 0; if (it.weapon) { it.weapon.mag &&= { ...it.weapon.mag, rounds: 0 }; it.weapon.tube = 0; } assert.ok(p.price(id) > p.offer(it), id); }
  for (const id of ITEM_IDS) { const it = makeItem(id); if (!it.weapon && !def(it).durability) continue; if (it.weapon) it.weapon.condition = 0.3; else it.wear = def(it).durability! * 0.3; const cost = p.repairCost(it), a = p.offer(it); p.money = 1e6; assert.equal(p.repair(it), null); assert.ok(p.offer(it) - a < cost, `${id}: ${p.offer(it) - a} for ${cost}`); }
  for (const r of RECIPES) assert.ok(ITEMS[r.id].value * r.n <= r.from.reduce((n, [i, k]) => n + ITEMS[i].value * k, 0) * 1.0001, r.id);
  assert.ok(REPAIR.price[0] === 1);
});

test('the workshop, the supplier and the medical station keep their rules', () => {
  const p = fresh(); p.money = 9000; const gun = p.carry.slots.primary1!;
  assert.match(p.buy('ar6')!, /level 3/); p.xp = 1200; assert.equal(p.buy('ar6'), null); assert.equal(p.buy('redDot'), null); p.xp = 3000; assert.equal(p.buy('holo'), null);
  assert.equal(p.fitPart(gun, 'redDot'), null); assert.equal(p.have('redDot'), 0); assert.equal(p.fitPart(gun, 'holo'), null); assert.equal(p.have('redDot'), 1); assert.equal(p.removePart(gun, 'sight'), null); assert.equal(p.have('holo'), 1);
  assert.ok(p.fitPart(gun, 'scope') && p.fitPart(gun, 'silencer9'));
  gun.weapon!.condition = 0.5; assert.equal(p.repair(gun), null); assert.equal(gun.weapon!.condition, 0.8); assert.ok(p.repair(gun));
  assert.ok(p.upgrade('workshop')); p.stash.add(makeItem('tools')); p.stash.add(makeItem('tools')); const before = p.money; assert.equal(p.upgrade('workshop'), null); assert.equal(p.money, before - 1000); assert.equal(p.have('tools'), 0); assert.equal(p.repair(gun), null); assert.equal(gun.weapon!.condition, 1);
  const n = p.have('bandage'); p.stash.add(makeItem('whisky')); assert.equal(p.craft(RECIPES[0]), null); assert.equal(p.have('bandage'), n + 3); assert.equal(p.have('whisky'), 0); assert.ok(p.craft(RECIPES[3]));
  p.stash.add(makeItem('tools')); assert.equal(p.upgrade('storage'), null); assert.equal(p.stash.h, 40);
});

test('every upgrade asks for things that can be found from the start', () => {
  const found = new Set(Object.values(CONTAINERS).flatMap((c) => c.entries.map((e) => e[0])));
  for (const s of STATION_IDS) for (const u of STATIONS[s].next) for (const [id] of u.parts) assert.ok(found.has(id), `${s} ${id}`);
  for (const r of RECIPES) for (const [id] of r.from) assert.ok(found.has(id) || RECIPES.some((q) => q.id === id), id);
  for (const id of Object.keys(UNLOCKS)) assert.ok(TRADE.stock.includes(id as never), id);
});

test('story contracts are complete and point at real places', () => {
  for (const s of STORY) { const c = storyContract(s, places)!; assert.ok(c && validContract(JSON.parse(JSON.stringify(c)), places), s.id); assert.ok(s.standing < STANDING.length && s.after.every((a) => STORY.findIndex((q) => q.id === a) < STORY.indexOf(s))); }
});

test('a new save reaches the Industrial Zone by playing, whatever is lost on the way', () => {
  let most = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const p = fresh(seed); let runs = 0;
    while (!p.unlocked.includes('industrial')) {
      assert.ok(++runs < 80, `seed ${seed} is stuck at ${p.story.join()}`);
      if (p.needsKit()) assert.equal(p.drawKit(), null);
      const offers = p.offers(open(p)), story = offers.find((c) => c.story);
      // Without a story contract, work for whoever is needed next.
      const wants = STORY.filter((s) => p.storyWaits(s)).map((s) => s.client), pick = story ?? offers.find((c) => wants.includes(c.client as ClientId)) ?? offers[0];
      p.accepted = pick.id; assert.ok(p.contract, 'accepted');
      const before = p.rep[pick.client], r = finish(p, seed % 3 && runs % 3 === 0 ? 'died' : 'complete');
      if (r.outcome === 'died') { assert.ok(p.contract?.id === pick.id, 'can be tried again'); continue; }
      assert.ok(p.rep[pick.client] > before); if (story) assert.ok(r.reveal && p.story.includes(story.story!));
      const q = Profile.unpack(JSON.parse(JSON.stringify(p.pack())), places); assert.deepEqual(q.story, p.story); assert.deepEqual(q.unlocked, p.unlocked);
    }
    most = Math.max(most, runs);
    p.refresh(open(p)); assert.ok(p.contracts.some((c) => c.zone === ('industrial' as ZoneId))); assert.ok(p.offers(open(p)).some((c) => c.story === 'nine-tonnes'));
    assert.ok(p.level >= 3, `level ${p.level}`);
  }
  assert.ok(most <= 22, `${most} deployments`);
});

test('after two losses the free kit comes with a borrowed gun, which cannot be sold', () => {
  const p = fresh(9); for (const i of [...p.stash.items]) p.stash.remove(i);
  const lose = (): void => { p.accepted = p.contracts[0].id; finish(p, 'died'); };
  lose(); assert.equal(p.drawKit(), null); assert.equal(p.carry.slots.primary1, null); lose(); assert.equal(p.drawKit(), null);
  const gun = p.carry.slots.primary1!; assert.ok(gun.issued && gun.id === 'vesk9' && p.carry.count('mag:vesk9') === 1); assert.ok(p.fitPart(gun, 'redDot')); assert.ok(p.repair(gun));
  p.stash.add(makeItem('brack12')); assert.ok(!p.loan, 'not with another long gun in the stash');
});

test('whatever a contract asks for fits into the free kit, and the deployment screen knows when it does not', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const p = fresh(seed); p.carry = new Carry(); assert.equal(p.drawKit(), null);
    for (const c of p.contracts) { p.accepted = c.id; assert.ok(p.roomForGoal(), `seed ${seed}: ${c.type} x${c.spots.length}`); }
    const c = p.contracts.find((q) => q.type === 'recover'); if (!c) continue;
    p.accepted = c.id; p.carry.slots.backpack = null; for (let i = 0; i < 12; i++) p.carry.stow(makeItem('mag:tarnp9')); assert.ok(!p.roomForGoal());
  }
});

test('saves from before progression still load', () => {
  const p = fresh(4), old = JSON.parse(JSON.stringify(p.pack())); for (const k of ['story', 'stations', 'history', 'called', 'second']) delete old[k]; old.version = 2; old.rep.desk = 40;
  const q = Profile.unpack(old, places); assert.deepEqual(q.stations, p.stations); assert.deepEqual(q.story, []); assert.equal(q.rep.desk, 40); assert.equal(q.stash.items.length, p.stash.items.length); assert.ok(q.offers().some((c) => c.story === 'first-call'));
});

test('an informant keeps another free way out open', () => {
  const p = fresh(5); p.accepted = p.contracts[0].id; let more = 0;
  for (let seed = 1; seed <= 12; seed++) { const plan = p.deploy('north')!, n = (informant: boolean): number => new GameSim(level, { seed, enemies: false, zones: plan.zones, mission: { ...plan, informant } }).mission!.exits.filter((e) => !e.needs).length; const a = n(false), b = n(true); assert.ok(b >= a); more += b - a; }
  assert.ok(more >= 8, `${more}`);
});
