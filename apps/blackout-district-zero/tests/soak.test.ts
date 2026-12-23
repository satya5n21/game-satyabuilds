import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildYard } from '../src/levels/yard.ts';
import { makeMag, makeWeapon } from '../src/sim/armoury.ts';
import { Bot } from '../src/sim/bot.ts';
import { GameSim } from '../src/sim/game.ts';
import { magItem } from '../src/sim/inventory.ts';

const DT = 1 / 60;

/** Ten simulated minutes of the bot fighting through the yard, restarting on death or victory. */
test('ten-minute combat soak: no errors, varied tactics, and enemies never freeze in a fight', () => {
  const tasks = new Map<string, number>(), lines = new Map<string, number>();
  let deaths = 0, clears = 0, kills = 0, shots = 0, enemyShots = 0, worst = 0, seed = 100, spent = 0, frames = 0, lifetimes = 0;
  const make = (): GameSim => {
    const g = new GameSim(buildYard(), { seed: seed++ });
    const h = g.player.hands;
    h.give(makeWeapon(seed % 2 ? 'ar6' : 'vesk9'), 0); h.give(makeWeapon('brack12'), 1);
    for (let i = 0; i < 6; i++) h.carry.stow(magItem(makeMag(h.slot(0)!.def.id)));
    h.carry.give('12ga', 24);
    g.player.body.pos = { x: -24, y: 0, z: 20 };
    return g;
  };
  let g = make(), bot = new Bot(), dead = 0;
  for (let t = 0; t < 600; t += DT) {
    const input = bot.drive(g, DT), t0 = performance.now();
    g.update(DT, input);
    const ms = performance.now() - t0;
    spent += ms; frames++; worst = Math.max(worst, ms);
    for (const e of g.events) {
      if (e.type === 'callout') lines.set(e.line, (lines.get(e.line) ?? 0) + 1);
      if (e.type === 'shot') { if (e.actor) enemyShots++; else shots++; }
    }
    g.events = [];
    for (const e of g.enemies) {
      if (e.dead) continue;
      if (e.awareness === 'combat') tasks.set(e.task, (tasks.get(e.task) ?? 0) + DT);
      assert.ok(Number.isFinite(e.pos.x + e.pos.y + e.pos.z + e.yaw), 'finite state');
      assert.ok(e.pos.y > -1 && Math.abs(e.pos.x) < 39 && Math.abs(e.pos.z) < 33, `enemy left the map at ${JSON.stringify(e.pos)}`);
    }
    assert.ok(g.player.pos.y > -1 && Math.abs(g.player.pos.x) < 39 && Math.abs(g.player.pos.z) < 33, `player left the map at ${JSON.stringify(g.player.pos)}`);
    if (g.player.dead) dead += DT;
    if (dead > 1.5 || g.cleared) {
      if (g.cleared) clears++; else deaths++;
      kills += g.kills; lifetimes += g.time; dead = 0; g = make(); bot = new Bot();
    }
  }
  kills += g.kills;
  const show = (m: Map<string, number>): string => [...m].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', ');
  console.log(`runs ${deaths + clears}: ${deaths} deaths, ${clears} clears, ${kills} kills, mean life ${(lifetimes / Math.max(1, deaths + clears)).toFixed(0)} s, shots ${shots}, enemy shots ${enemyShots}`);
  console.log(`tasks (s): ${show(tasks)}`);
  console.log(`callouts: ${show(lines)}`);
  console.log(`sim ${(spent / frames).toFixed(2)} ms mean, ${worst.toFixed(1)} ms worst`);
  for (const k of ['engage', 'toCover', 'inCover', 'peek', 'flank']) assert.ok((tasks.get(k) ?? 0) > 1, `enemies never used ${k}`);
  for (const k of ['contact', 'reloading', 'flanking', 'searching', 'lost']) assert.ok(lines.has(k), `never heard ${k}`);
  assert.ok(kills > 5);
  assert.ok(spent / frames < 3, 'simulation stays well inside the frame budget');
});
