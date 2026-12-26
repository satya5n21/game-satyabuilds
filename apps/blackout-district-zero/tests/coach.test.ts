import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildHideout } from '../src/levels/hideout.ts';
import { LEVELS } from '../src/levels/index.ts';
import type { GameSim } from '../src/sim/game.ts';
import { Profile } from '../src/sim/profile.ts';
import { Coach } from '../src/ui/coach.ts';
import { DEFAULTS } from '../src/ui/settings.ts';

const field = (o: { health?: number; medkit?: number; torch?: boolean; done?: boolean; searched?: number; leaving?: object } = {}): GameSim => ({
  mission: { outcome: null, leaving: o.leaving ?? null, searched: o.searched ?? 0, primaryDone: () => !!o.done }, target: null,
  player: { dead: false, bleeding: false, health: o.health ?? 100, torch: !!o.torch, hands: { supplies: { medkit: o.medkit ?? 0, bandage: 1 } } },
}) as unknown as GameSim;

test('the shelter points at the board, then at the door, and only before the first deployment', () => {
  const p = Profile.fresh(3, LEVELS.district().places!), c = new Coach(), g = { level: buildHideout() } as unknown as GameSim;
  assert.equal(c.shelter(g, p, DEFAULTS)?.id, 'board');
  p.accepted = p.contracts[0].id; assert.equal(c.shelter(g, p, DEFAULTS)?.id, 'leave');
  p.tally.deployments = 1; assert.equal(c.shelter(g, p, DEFAULTS), null);
});

test('field advice comes once each, ends when followed, and stops after the first deployment', () => {
  const p = Profile.fresh(3, LEVELS.district().places!), c = new Coach(), at = (g: GameSim, light = 0.2, dt = 0.1): string | undefined => c.field(g, p, DEFAULTS, light, dt)?.id;
  p.tally.deployments = 1;
  assert.equal(at(field()), 'goal'); assert.equal(at(field(), 0.2, 20), undefined);
  assert.equal(at(field(), 0.001), 'torch'); assert.equal(at(field({ torch: true }), 0.001), undefined); assert.equal(at(field(), 0.001), undefined);
  assert.equal(at(field({ health: 30 })), undefined, 'no advice to use a medkit that is not there');
  assert.equal(at(field({ health: 30, medkit: 1 })), 'heal'); assert.equal(at(field({ health: 90, medkit: 1 })), undefined);
  assert.equal(at(field({ done: true })), 'out'); assert.equal(at(field({ done: true, leaving: {} })), undefined);
  p.tally.deployments = 2; c.reset(); assert.equal(at(field()), undefined);
});
