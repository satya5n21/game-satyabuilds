/**
 * The bot plays from a new save until the Industrial Zone opens, spending its money the way a sensible player would.
 * `node tools/career.ts [seed] [most deployments]`. Every mission is really played, without a screen.
 */
import { ITEMS, type ItemId } from '../src/data/items.ts';
import { STATION_IDS, unlockLevel } from '../src/data/progress.ts';
import { STORY } from '../src/data/story.ts';
import { LEVELS } from '../src/levels/index.ts';
import { Bot } from '../src/sim/bot.ts';
import { GameSim } from '../src/sim/game.ts';
import { Profile } from '../src/sim/profile.ts';

const seed = Number(process.argv[2] ?? 1), most = Number(process.argv[3] ?? 60), DT = 1 / 60, level = LEVELS.district(), places = level.places!;
const open = (p: Profile) => places.filter((q) => p.zones().includes(q.zone!));
const p = Profile.fresh(seed, places.filter((q) => q.zone === 'forest' || q.zone === 'downtown')), count = { complete: 0, incomplete: 0, died: 0, abandoned: 0 };
const need = new Set<ItemId>(['tools', 'pills', 'whisky', 'radio', 'laptop', 'drive']);
let runs = 0, minutes = 0, kits = 0;

/** Sells what no station needs, repairs, and buys a weapon, a vest and medicine while it can pay for them. */
function shop(): string[] {
  const did: string[] = [], c = p.carry, buy = (id: ItemId, keep = 0): boolean => p.money - p.price(id) >= keep && p.level >= unlockLevel(id) && !p.buy(id);
  // Spare guns stay up to two of a kind, everything else that no station needs is money.
  for (const from of [...c.grids(), p.stash]) for (const it of [...from.items]) {
    const spare = ITEMS[it.id].kind === 'weapon' && p.have(it.id) > 1;
    if ((ITEMS[it.id].kind === 'valuable' && !need.has(it.id)) || spare) p.sell(it, from); else if (need.has(it.id) && from !== p.stash) { from.remove(it); p.stash.add(it); }
  }
  for (const s of STATION_IDS) if (!p.upgrade(s)) did.push(`${s} ${p.stations[s]}`);
  const take = (slot: 'primary1' | 'armour', ids: ItemId[]): void => {
    if (c.slots[slot]) return;
    let it = p.stash.items.find((q) => ids.includes(q.id)); if (!it) for (const id of ids) if (buy(id, 60)) { it = p.stash.items.find((q) => q.id === id); break; }
    if (it) { p.stash.remove(it); c.slots[slot] = it; did.push(ITEMS[it.id].name); }
  };
  if (p.needsKit()) { p.drawKit(); kits++; }
  take('primary1', ['ar6', 'vesk9', 'brack12']); take('armour', ['plateVest', 'patrolVest']);
  const w = c.slots.primary1?.weapon; if (w && w.condition < 0.75) p.repair(c.slots.primary1!);
  if (w) { const mag = `mag:${w.def.id}` as ItemId, id: ItemId = w.def.reload.type === 'tube' ? '12ga' : mag; const n = (): number => c.count(id); for (let i = 0; i < 4 && n() < (id === '12ga' ? 14 : 3); i++) { const have = p.stash.items.find((q) => q.id === id); if (!have && !buy(id)) break; const it = p.stash.items.find((q) => q.id === id); if (!it || !c.stow(it)) break; p.stash.remove(it); } if (w.mag) w.mag.rounds = w.mag.capacity; else w.tube = w.def.capacity; for (const m of c.mags()) if (m.mag) m.mag.rounds = m.mag.capacity; }
  for (const id of ['bandage', 'medkit'] as const) while (c.count(id) < (id === 'bandage' ? 2 : 1)) { let it = p.stash.items.find((q) => q.id === id); if (!it && buy(id)) it = p.stash.items.find((q) => q.id === id); if (!it) break; p.stash.remove(it); if (!c.stow(it)) { p.stash.add(it); break; } }
  return did;
}

while (!p.unlocked.includes('industrial') && runs < most) {
  const did = shop(), offers = p.offers(open(p)), wants = STORY.filter((s) => p.storyWaits(s)).map((s) => s.client), c = offers.find((q) => q.story) ?? offers.find((q) => wants.includes(q.client)) ?? offers[0];
  p.accepted = c.id; const ins = level.entries!.filter((e) => e.zone === c.zone), entry = ins[runs % ins.length].id, plan = p.deploy(entry)!, gun = p.carry.slots.primary1?.id ?? p.carry.slots.sidearm?.id;
  const g = new GameSim(level, { seed: seed * 1000 + runs, enemies: true, carry: p.carry, mission: plan, zones: plan.zones, condition: plan.condition }), bot = new Bot(); bot.careful = true;
  while (!g.mission!.outcome && g.time < 400) { g.update(DT, bot.drive(g, DT)); g.events = []; }
  if (!g.mission!.outcome) { const q = g.player, h = q.hands, foe = g.enemies.filter((e) => !e.dead).sort((a, b) => Math.hypot(a.pos.x - q.pos.x, a.pos.z - q.pos.z) - Math.hypot(b.pos.x - q.pos.x, b.pos.z - q.pos.z))[0]; console.log('   stopped at', JSON.stringify(q.pos), h.state, h.active, h.slots.map((w) => w && `${w.def.id} ${w.mag?.rounds ?? w.tube}+${h.spareRounds(w)}`).join(' '), 'nearest foe', JSON.stringify(foe?.pos), foe?.awareness, JSON.stringify((bot as unknown as { errand: unknown }).errand), 'looking at', g.target?.kind, g.target?.label, 'things here', g.pickups.filter((k) => !k.taken && Math.hypot(k.pos.x - q.pos.x, k.pos.z - q.pos.z) < 2.5).map((k) => `${k.item.id} ${JSON.stringify(k.pos)}`).join(' '), 'room', q.carry.grids().map((x) => `${x.items.length} in ${x.w}x${x.h}`).join(', '), q.carry.weight().toFixed(1)); g.events = []; g.update(DT, { ...bot.drive(g, DT), interact: true }); console.log('   says', g.events.filter((e) => e.type === 'notice').map((e) => (e as { text: string }).text).join()); }
  const r = p.settle(g, open(p), !g.mission!.outcome); runs++; minutes += g.time / 60; count[r.outcome]++;
  console.log(`${String(runs).padStart(2)} ${c.story ? 'STORY' : '     '} ${c.type.padEnd(10)} ${c.place.padEnd(10)} ${String(gun).padEnd(7)} ${r.outcome.padEnd(10)} ${g.time.toFixed(0).padStart(4)} s  ${String(r.kills).padStart(2)} kills  level ${p.level}  ${p.money} marks  rep ${Object.values(p.rep).join('/')} ${did.join(', ')}${r.unlocks.length ? ` | sells ${r.unlocks.length} more` : ''}`);
}
const ok = p.unlocked.includes('industrial');
console.log(`${ok ? 'OPEN' : 'STUCK'} seed ${seed}: ${runs} deployments, ${minutes.toFixed(0)} minutes in the field, ${JSON.stringify(count)}, free kit ${kits} times, level ${p.level}, stations ${Object.values(p.stations).join('')}, story ${p.story.length}`);
process.exitCode = ok ? 0 : 1;
