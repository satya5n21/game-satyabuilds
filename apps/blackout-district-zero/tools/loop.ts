/** Milestone 3 acceptance with real key and mouse events: contract, loadout, loot, extraction, saving, death. `node tools/loop.ts [screenshot folder]`; the dev server must be running. */
import { strict as assert } from 'node:assert';
import { Browser, sleep } from './browser.ts';
import { person } from './person.ts';

const out = process.argv[2], b = await Browser.open('http://localhost:5190/');
const { button, done, get, shot, spot, at, click, press, drag, playing, face, walkTo, station, beside, loot, boot, leaveBy } = person(b, out);
let step = 'start';

try {
  step = 'new game'; await boot(); await b.run('localStorage.removeItem("blackout-district-zero:save"); localStorage.removeItem("blackout-district-zero:save-backup")');
  await click('New game'); await playing('hideout'); assert.ok(await b.run('return !!localStorage.getItem("blackout-district-zero:save")')); done('main menu starts a new game in the hideout');

  step = 'contract'; await station('missions', [-3, -3.9]); const offers = await get<{ title: string; type: string }[]>('me.contracts.map((c) => ({ title: c.title, type: c.type }))');
  const intel = offers.find((c) => c.type === 'intel')!; await click(intel.title); await click('Accept'); assert.equal(await get('me.contract.title'), intel.title); await shot('1-contracts');
  await b.tap('Escape'); await playing('hideout'); done('accept a contract at the board', intel.title);

  step = 'loadout'; await walkTo(1.8, -0.4, 0.5); await walkTo(5.4, -0.4, 0.5); await station('stash', [7.7, -1.2]);
  await drag(await spot('.stash .item[data-id="patrolVest"]'), await spot('.slot.armour')); assert.equal(await get('me.carry.slots.armour?.id'), 'patrolVest', 'vest dragged into its slot');
  const kit = await spot('.stash .item[data-id="medkit"]'); await at(...kit); await press(); await sleep(120); assert.match(await b.run<string>('return document.querySelector(".screen footer").textContent'), /Restores 65 health/); await click('Take'); assert.equal(await get('me.carry.count("medkit")'), 1);
  // Pick the shotgun up, turn it, and put it down lying the other way.
  const gun = await spot('.stash .item[data-id="brack12"]'), cell = await b.run<number>('return document.querySelector(".stash .grid").getBoundingClientRect().width / 10'); await at(...gun); await button(true); await at(gun[0], gun[1] + 40); await b.tap('KeyR'); await at(gun[0], gun[1] + cell * 5); await sleep(80); await shot('2-stash'); await button(false); await sleep(150);
  assert.equal(await get('me.stash.items.find((i) => i.id === "brack12").rot'), true, 'shotgun turned'); await b.tap('KeyI'); await playing('hideout'); done('equip by dragging, turning, clicking and taking from the stash');

  step = 'supplier'; await station('supplier', [6.4, 4.6]); const money = await get<number>('me.money'), price = await b.run<number>('return bdz.profile.price("bandage")');
  await at(...(await spot('button[aria-label^="Buy Bandage"]'))); await press(); await sleep(150); assert.equal(await get('me.money'), money - price);
  await at(...(await spot('.stash .item[data-id="brack12"]'))); await press(); await sleep(150); await shot('3-supplier'); await click('Sell for'); assert.ok((await get<number>('me.money')) > money); await click('Close'); await playing('hideout'); done('buy and sell', `${money} to ${await get<number>('me.money')} marks`);

  step = 'deploy'; await walkTo(5, 0.2, 0.6); await walkTo(1.8, -0.4, 0.5); await station('deploy', [-8, 0.7]); const way = await get<{ name: string; x: number; z: number }>('(() => { const e = a.district.entries.find((e) => e.zone === me.contract.zone); return { name: e.name, x: e.pos.x, z: e.pos.z }; })()'); await click(way.name); await shot('4-deploy'); const pack = await get<string>('JSON.stringify(me.pack().carry)'); await click('Deploy', 'button.primary'); await playing('district');
  assert.ok(await get<boolean>(`g.enemies.length >= 4 && Math.hypot(p.pos.x - ${way.x}, p.pos.z - ${way.z}) < 2 && h.weapon.def.id === "vesk9"`)); await sleep(900); await shot('5-arrival');
  // Nobody shoots during the checks of the loop itself; fights have their own tests.
  await b.run('bdz.sim.enemies = []; bdz.sim.squads = []'); done('deploy at the chosen entry');

  step = 'loot'; const id = await get<string>('g.stashes.filter((s) => s.grid.items.length > 1 && s.def && s.grid.items.every((i) => !i.weapon))[0].id'), box = `g.stashes.find((s) => s.id === '${id}')`;
  const c = await beside(`${box}.pos`), had = await get<number>('p.carry.all().length'); await face(c[0], c[1], c[2]); await sleep(120); assert.match(await get<string>('g.target?.label ?? "nothing"'), /^Search /); await b.tap('KeyF'); await sleep(400); assert.ok(await get<boolean>('!!g.searching'));
  await b.until('bdz.mode === "screen"', 8); const inside = await loot(`${box}.grid`), clock = await get<number>('g.time'); await sleep(250); await shot('6-loot'); assert.ok((await get<number>('g.time')) > clock, 'the game keeps running'); await click('Take everything'); assert.ok((await loot(`${box}.grid`)) < inside); await b.tap('Escape'); await playing('district'); done('search a container and take what is inside', `${await get<number>('p.carry.all().length') - had} more things carried`);

  step = 'objective'; const o = await beside('g.pickups.find((x) => x.item.id === "dossier").pos'); await face(o[0], o[1], o[2]); await sleep(120); await shot('7-objective'); await b.tap('KeyF'); await sleep(200); assert.equal(await get('g.mission.primaryDone()'), true); done('pick up the objective');
  step = 'extract'; const before = await get<{ xp: number; money: number }>('({ xp: me.xp, money: me.money })'), pay = await get<number>('me.contract.money'); await leaveBy(); assert.ok(await get<boolean>('!!g.mission.leaving')); await sleep(1200); await shot('8-extracting'); await b.until('bdz.mode === "screen" && bdz.place === "hideout"', 25); await sleep(300); await shot('9-results');
  assert.match(await b.run<string>('return document.querySelector(".screen h2").textContent'), /Contract complete/); assert.ok((await get<number>('me.money')) >= before.money + pay); assert.ok((await get<number>('me.xp')) > before.xp); await click('Back to the hideout'); await playing('hideout'); assert.equal(await get('p.health'), 100); done('extract, results and rewards', `${before.money} to ${await get<number>('me.money')} marks`);

  step = 'save'; const state = 'JSON.stringify({ ...me.pack(), running: null })', kept = await get<string>(state); await b.send('Page.reload'); await sleep(800); await boot(); await click('Continue'); await playing('hideout'); assert.equal(await get(state), kept); done('reload the page and find everything saved');

  step = 'interrupted'; await b.run(`const p = bdz.profile; p.accepted = p.contracts[0].id; bdz.openScreen('deploy')`); await click('Deploy', 'button.primary'); await playing('district'); const left = await get<string>('JSON.stringify(me.pack().carry)'); await b.run('bdz.sim.player.carry.slots.primary1 = null; removeEventListener("beforeunload", () => {})'); await b.send('Page.enable'); void b.send('Page.reload').catch(() => {}); await sleep(500); await b.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); await sleep(600); await boot(); await click('Continue'); await playing('hideout'); assert.equal(await get('JSON.stringify(me.pack().carry)'), left); done('closing the page in a deployment gives the loadout back');

  step = 'death'; const safe = 'JSON.stringify([me.stash.items.map((i) => [i.id, i.n, i.x, i.y]), me.money, me.rep])', stash = await get<string>(safe), xp = await get<number>('me.xp'); await b.run(`const p = bdz.profile; p.accepted = p.contracts[0].id; bdz.openScreen('deploy')`); await click('Deploy', 'button.primary'); await playing('district'); const again = await get<string>('me.contract.id');
  await b.run('const p = bdz.sim.player; p.vest = 0; p.health = 5; p.hurt(60, "torso", 9999, bdz.sim.enemies[0].id, { x: 0, y: 0, z: 1 }, 12)'); await b.until('bdz.menus.screen === "death"', 8); await sleep(200); await shot('10-death'); await click('See what is left'); await b.until('bdz.mode === "screen" && bdz.place === "hideout"', 10); await sleep(200); await shot('11-lost'); await click('Back to the hideout'); await playing('hideout');
  assert.equal(await get('me.carry.empty()'), true); assert.equal(await get(safe), stash); assert.ok((await get<number>('me.xp')) >= xp); assert.equal(await get('me.contract.id'), again); done('dying removes the loadout and nothing else');

  step = 'free kit'; await b.run(`bdz.openScreen('deploy')`); await click('Draw the free kit'); assert.equal(await get('me.carry.slots.sidearm.id'), 'tarnp9'); await click('Deploy', 'button.primary'); await playing('district'); await sleep(900); await shot('12-free-kit');
  assert.ok(await b.run<boolean>('let on = false; bdz.hands.scene.traverseVisible((o) => { if (o.isMesh && o.parent.parent?.parent === bdz.hands.gun) on = true; }); return on || bdz.hands.models.get("tarnp9").root.visible'), 'the pistol is visible'); done('deploy again with the free kit');
  step = 'abandon'; await b.run('document.exitPointerLock()'); await b.until('bdz.mode === "pause"', 3); await sleep(300); await click('Abandon deployment'); await shot('13-abandon'); await click('Abandon it'); await b.until('bdz.mode === "screen" && bdz.place === "hideout"', 10); assert.match(await b.run<string>('return document.querySelector(".screen h2").textContent'), /abandoned/); assert.equal(await get('me.carry.empty()'), true); await click('Back to the hideout'); await playing('hideout'); done('abandoning warns first and counts as a loss');

  step = 'yard'; await sleep(1200); await b.run(`bdz.sim.events.push({ type: 'station', kind: 'range' })`); await playing('yard'); await b.run('document.exitPointerLock()'); await b.until('bdz.mode === "pause"', 3); await sleep(1300); await click('Go back to the hideout'); await playing('hideout'); done('visit the training yard and come back'); void pack;
  const bad = [...new Set(b.problems)].filter((p) => !p.includes('X4122') && !p.includes('beforeunload')); assert.equal(bad.length, 0, bad.join('\n')); done('no errors in the console');
} catch (e) { console.log(`FAIL at ${step}: ${(e as Error).message}`); await shot('failure'); process.exitCode = 1; if (b.problems.length) console.log([...new Set(b.problems)].join('\n').slice(0, 1500)); } finally { await b.close(); }
