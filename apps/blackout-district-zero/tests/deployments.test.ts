import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEVELS } from '../src/levels/index.ts';
import { Bot } from '../src/sim/bot.ts';
import { ALL_ZONES, GameSim } from '../src/sim/game.ts';
import { idleInput } from '../src/sim/player.ts';
import { Profile } from '../src/sim/profile.ts';

const DT = 1 / 60, level = LEVELS.district();
const deploy = (seed: number, contract = seed): GameSim => {
  const p = Profile.fresh(seed, level.places!), c = p.contracts[contract % p.contracts.length]; p.accepted = c.id;
  const ins = level.entries!.filter((e) => e.zone === c.zone), plan = p.deploy(ins[seed % ins.length].id, ALL_ZONES)!;
  return new GameSim(level, { seed, enemies: true, carry: p.carry, mission: plan, zones: plan.zones, condition: plan.condition });
};

test('random contracts can be finished on foot: reach the objective, take it, walk out', () => {
  const types = new Set<string>();
  for (let seed = 1; seed <= 12; seed++) {
    const g = deploy(seed), bot = new Bot(), c = g.mission!.contract; types.add(c.type);
    // Kept alive and supplied: this is about the map and the rules, not about winning fights.
    while (!g.mission!.outcome && g.time < 600) { g.player.health = 100; g.player.bleeding = false; for (const w of g.player.hands.slots) if (w?.mag && w.mag.rounds < 3) w.mag.rounds = w.mag.capacity; g.update(DT, bot.drive(g, DT)); g.events = []; }
    assert.equal(g.mission!.outcome, 'extracted', `seed ${seed}: ${c.type} at ${c.place} never got out, last at ${JSON.stringify(g.player.pos)}`);
    assert.ok(g.mission!.primaryDone(), `seed ${seed}: ${c.type} at ${c.place} left without the objective`);
  }
  assert.ok(types.size >= 2, 'more than one kind of contract was played');
});

test('nobody shoots at a player who has only just arrived', () => {
  for (let seed = 1; seed <= 24; seed++) {
    const g = deploy(seed);
    while (g.time < 5) { g.update(DT, idleInput()); assert.ok(!g.events.some((e) => e.type === 'shot' && g.enemies.find((n) => n.id === e.actor)?.foe === g.player), `seed ${seed}: shot at ${g.time.toFixed(1)} s after arriving by ${g.mission!.entry.id}`); g.events = []; }
  }
});
