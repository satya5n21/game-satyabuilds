/** Pictures of every station screen with a mid-game save. `node tools/stations.ts <folder> [width] [height]`; the dev server must be running. */
import { Browser, sleep } from './browser.ts';

const [out, w = '1600', h = '900'] = process.argv.slice(2), b = await Browser.open('http://localhost:5190/', { width: +w, height: +h });
await b.until('window.bdz', 40); await b.until('document.querySelector(".menu h1") && !document.querySelector(".loading:not(.gone)")', 40);
await b.run('[...document.querySelectorAll("button")].find((x) => /^New/.test(x.textContent)).click()'); await b.until('bdz.place === "hideout" && bdz.profile', 40); await sleep(1200);
await b.shot(`${out}/shelter.jpg`);
await b.run(`const p = bdz.profile; p.money = 9000; p.xp = 1500; p.rep = { halcyon: 20, relief: 9, desk: 50 }; p.story = ['first-call']; p.stations.operations = 3; p.stations.intelligence = 2; for (const it of p.stash.items) if (it.weapon) it.weapon.condition = 0.6; p.buy('ar6'); p.buy('redDot'); p.buy('weaponLight'); const s = p.carry.slots.primary1; if (s?.weapon) s.weapon.condition = 0.55`);
for (const k of ['missions', 'archive', 'stash', 'supplier', 'workshop', 'clinic']) { await b.run(`bdz.openScreen(${JSON.stringify(k)})`); await sleep(500); await b.shot(`${out}/${k}.jpg`); }
await b.run('const p = bdz.profile; p.accepted = p.offers()[0].id; bdz.openScreen("deploy")'); await sleep(500); await b.shot(`${out}/deploy.jpg`);
console.log(b.problems.length ? b.problems.join('\n') : 'no errors'); await b.close();
