/**
 * The bot plays whole deployments without a screen and reports how they end. `node tools/deployments.ts [count] [first seed] [immortal]`.
 * With \`immortal\` its health is kept up, which shows whether every contract can be finished.
 */
import { LEVELS } from '../src/levels/index.ts';
import { Bot } from '../src/sim/bot.ts';
import { ALL_ZONES, GameSim } from '../src/sim/game.ts';
import { Profile } from '../src/sim/profile.ts';

const count = Number(process.argv[2] ?? 6), first = Number(process.argv[3] ?? 1), immortal = process.argv[4] === 'immortal', DT = 1 / 60, level = LEVELS.district();
let bad = 0;
for (let seed = first; seed < first + count; seed++) {
  const p = Profile.fresh(seed, level.places!), c = p.contracts[seed % p.contracts.length], ins = level.entries!.filter((e) => e.zone === c.zone), entry = ins[seed % ins.length].id;
  p.accepted = c.id; const plan = p.deploy(entry, ALL_ZONES)!, g = new GameSim(level, { seed, enemies: true, carry: p.carry, mission: plan, zones: plan.zones, condition: plan.condition }), bot = new Bot();
  let spent = 0, worst = 0, n = 0, seen = 0, fight = 0, first = -1; const began = performance.now();
  while (!g.mission!.outcome && g.time < 600) {
    if (immortal) { g.player.health = 100; g.player.bleeding = false; for (const w of g.player.hands.slots) if (w?.mag && w.mag.rounds < 3) w.mag.rounds = w.mag.capacity; }
    const t = performance.now(); g.update(DT, bot.drive(g, DT)); const ms = performance.now() - t; spent += ms; n++; worst = Math.max(worst, ms); g.events = [];
    if (g.enemies.some((e) => !e.dead && e.awareness === 'combat')) { fight += DT; if (first < 0) first = g.time; } else seen += DT;
  }
  const q = g.player.pos, ok = immortal ? g.mission!.outcome === 'extracted' && g.mission!.primaryDone() : g.mission!.outcome !== null; if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'BAD '} seed ${seed} ${c.type} at ${c.place} (${c.zone}, ${plan.condition}) from ${entry}: ${g.mission!.outcome ?? 'unfinished'} after ${g.time.toFixed(0)} s, goal ${g.mission!.primaryDone()}, ${g.kills} of ${g.enemies.length} down, first contact ${first.toFixed(0)} s, fighting ${fight.toFixed(0)} s, sim ${(spent / n).toFixed(2)} ms mean ${worst.toFixed(0)} worst, took ${((performance.now() - began) / 1000).toFixed(0)} s${ok ? '' : ` STUCK at ${q.x.toFixed(1)} ${q.y.toFixed(1)} ${q.z.toFixed(1)}`}`);
}
process.exitCode = bad ? 1 : 0;
