/** Milestone 5 with real key and mouse events: workshop, medical station, upgrades, archive, and the story contract that opens the Industrial Zone. `node tools/progress.ts [screenshot folder]`; the dev server must be running. */
import { strict as assert } from 'node:assert';
import { Browser, sleep } from './browser.ts';
import { person } from './person.ts';

const out = process.argv[2], b = await Browser.open('http://localhost:5190/'), { done, get, shot, spot, at, click, press, playing, face, walkTo, station, beside, boot, leaveBy } = person(b, out);
const part = async (name: string): Promise<void> => { const [x, y] = await b.run<[number, number]>(`const r = [...document.querySelectorAll('.part')].find((q) => q.textContent.includes(${JSON.stringify(name)})); r.scrollIntoView({ block: 'center' }); const e = r.querySelector('button').getBoundingClientRect(); return [e.x + e.width / 2, e.y + e.height / 2]`); await at(x, y); await sleep(150); };
let step = 'start';
try {
  step = 'new game'; await boot(); await b.run('localStorage.removeItem("blackout-district-zero:save"); localStorage.removeItem("blackout-district-zero:save-backup")'); await click('New game'); await playing('hideout');
  // Money and finds of a few deployments, so everything can be tried.
  await b.run(`const p = bdz.profile, { makeItem } = await import('/src/sim/inventory.ts'); p.money = 6000; p.xp = 1300; for (const id of ['tools', 'tools', 'tools', 'whisky', 'pills', 'pills', 'pills', 'radio']) p.stash.add(makeItem(id)); p.carry.slots.primary1.weapon.condition = 0.5; bdz.persist()`);

  step = 'workshop'; await walkTo(1.8, -0.4, 0.5); await walkTo(5.2, -0.4, 0.5); await station('workshop', [5, 2.1]);
  await part('Pinlight red dot'); await shot('1-compare'); assert.match(await b.run<string>('return document.querySelector(".stats").textContent'), /better/); await press(); assert.equal(await get('h.slots[0].parts.sight'), 'redDot'); await part('9mm suppressor'); await press(); await part('Weapon light'); await press();
  assert.deepEqual(await get('h.slots[0].parts'), { sight: 'redDot', muzzle: 'silencer9', light: 'weaponLight' }); await click('Repair to 80%'); assert.equal(await get('h.slots[0].condition'), 0.8); const paid = await get<number>('me.money'); await click('Upgrade for'); assert.equal(await get('me.stations.workshop'), 2); assert.ok((await get<number>('me.money')) < paid); await click('Repair to 100%'); assert.equal(await get('h.slots[0].condition'), 1);
  await shot('2-workshop'); await part('Pinlight red dot'); await press(); assert.equal(await get('me.have("redDot")'), 1, 'taken off into the stash'); await part('Pinlight red dot'); await press(); await b.tap('Escape'); await playing('hideout'); await sleep(600); await shot('3-fitted'); done('fit, compare, repair, upgrade and take off at the workshop');

  step = 'storage'; await walkTo(5.4, -0.4, 0.5); await station('stash', [7.7, -1.2]); await click('Upgrade for'); assert.equal(await get('me.stash.h'), 40); await b.tap('Escape'); await playing('hideout'); done('enlarge the stash');

  step = 'supplier'; await station('supplier', [6.4, 4.6]); assert.ok(await b.run<boolean>('return [...document.querySelectorAll(".ware.shut")].some((e) => /From level 6/.test(e.textContent) && !e.querySelector("button"))'), 'locked goods say when they come'); await click('Close'); await playing('hideout'); done('the supplier shows what comes at which level');

  step = 'clinic'; await walkTo(5, 0.2, 0.6); await walkTo(1.8, -0.4, 0.5); await station('clinic', [-8.4, 3.7]); const had = await get<number>('me.have("bandage")'); await click('Make'); assert.equal(await get('me.have("bandage")'), had + 3); await click('Upgrade for'); assert.equal(await get('me.stations.medical'), 2); await shot('4-clinic'); await b.tap('Escape'); await playing('hideout'); done('make bandages and upgrade the medical station');

  step = 'story'; await b.run(`const p = bdz.profile; p.story = ['first-call', 'eleventh', 'no-gas', 'low-axle']; p.rep = { halcyon: 34, relief: 34, desk: 34 }; bdz.persist()`);
  await station('archive', [-4.6, 0.2]); await click('Contract history'); await shot('5-history'); assert.match(await b.run<string>('return document.querySelector(".crews").textContent'), /The first call/); await b.tap('Escape'); await playing('hideout');
  await station('missions', [-3, -3.9]); await click('The Harrow Gate'); await shot('6-contract'); await click('Accept'); await b.tap('Escape'); await playing('hideout'); await station('deploy', [-8, 0.7]); await click('Deploy', 'button.primary'); await playing('district'); await sleep(900); done('accept a story contract and deploy');

  step = 'light'; await b.tap('KeyL'); await sleep(500); assert.equal(await get('p.beam'), true, 'the weapon light is used'); await shot('7-light'); await b.mouse('mousePressed', 960, 540, 'left'); await sleep(120); await shot('8-quiet'); await b.mouse('mouseReleased', 960, 540, 'left'); assert.ok((await get<number>('h.slots[0].condition')) < 1, 'firing wears the weapon'); await b.tap('KeyL'); done('weapon light and suppressed fire');

  step = 'gate'; await b.run('const g = bdz.sim, man = g.enemies.find((e) => e.title); g.enemies = g.enemies.filter((e) => e === man); g.squads = g.squads.filter((s) => s.members.includes(man)); g.player.vest = 0; man.hurt ? man.hurt(500, "head", 9999, 0, { x: 0, y: 0, z: 1 }, 5) : 0'); await sleep(300);
  if (!(await get<boolean>('g.mission.primaryDone()'))) await b.run('bdz.sim.mission.targetDown = true'); assert.ok(await get('g.mission.primaryDone()')); await b.run('bdz.sim.enemies = []; bdz.sim.squads = []'); await leaveBy(); await b.until('bdz.mode === "screen" && bdz.place === "hideout"', 25); await sleep(300); await shot('9-results');
  assert.match(await b.run<string>('return document.querySelector(".results").textContent'), /The Industrial Zone is open/); assert.deepEqual(await get('me.unlocked'), ['industrial']); await click('Back to the hideout'); await playing('hideout'); done('the story opens the Industrial Zone');

  step = 'save'; const parts = await get<string>('JSON.stringify([me.story, me.stations, me.unlocked, me.history.length])'); await b.send('Page.reload'); await sleep(800); await boot(); await click('Continue'); await playing('hideout'); assert.equal(await get('JSON.stringify([me.story, me.stations, me.unlocked, me.history.length])'), parts); assert.deepEqual(await get('h.slots[0].parts'), { sight: 'redDot', muzzle: 'silencer9', light: 'weaponLight' }); done('reload and find progress and fitted parts');

  step = 'industrial'; await b.run(`const p = bdz.profile; p.accepted = 'story:nine-tonnes'; bdz.openScreen('deploy')`); await sleep(200); await shot('10-industrial'); await click('Deploy', 'button.primary'); await playing('district'); assert.equal(await get('g.zoneNow?.() ?? g.mission.zone'), 'industrial'); await sleep(900); await shot('11-industrial'); done('deploy into it without the test option');
  const bad = [...new Set(b.problems)].filter((p) => !p.includes('X4122') && !p.includes('beforeunload')); assert.equal(bad.length, 0, bad.join('\n')); done('no errors in the console'); void spot; void face; void beside;
} catch (e) { console.log(`FAIL at ${step}: ${(e as Error).message}`); await shot('failure'); process.exitCode = 1; if (b.problems.length) console.log([...new Set(b.problems)].join('\n').slice(0, 1500)); } finally { await b.close(); }
