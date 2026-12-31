// Plays the real game in a browser: node tests/playtest.mjs <viewport> [url]. Screenshots go to .playtest/<viewport>/.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const sizes = { extras: [1280, 720], desktop: [1280, 720], small: [1024, 600], phone: [390, 844], sideways: [844, 390] };
const name = process.argv[2] ?? 'desktop', base = process.argv[3] ?? 'http://127.0.0.1:5196/';
const [width, height] = sizes[name], touch = name === 'phone' || name === 'sideways';
const out = fileURLToPath(new URL(`../.playtest/${name}/`, import.meta.url)); mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1, permissions: ['clipboard-read', 'clipboard-write'] });
const page = await ctx.newPage(), errors = [];
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const state = async () => JSON.parse(await page.evaluate(() => window.render_game_to_text?.() ?? '{}'));
const shot = (n) => page.screenshot({ path: `${out}${n}.png` });
const ok = (c, m) => { if (!c) throw new Error(m); console.log(`  ok ${m}`); };
const until = async (p, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { const s = await state(); if (p(s)) return s; await page.waitForTimeout(25); } throw new Error(`timed out in ${JSON.stringify(await state())}`); };
async function toss(power = 0.8, angle = 42, snap) {
  const portrait = width < height, s = width / (portrait ? 760 : 900 * width / height), d = power * (portrait ? 120 : 160 / 1.15) * s, a = angle * Math.PI / 180;
  const x = width * 0.4, y = height * 0.45; await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - Math.cos(a) * d, y + Math.sin(a) * d, { steps: 6 });
  if (snap) { await page.waitForTimeout(150); await shot(snap); } await page.mouse.up();
}
// Throws until one lands, as a player would after a miss.
async function throwUntilLanded(snap) { for (let i = 0; i < 9; i++) { await until((s) => s.phase === 'aim'); await toss(0.75 + (i % 4) * 0.06, 44, i ? 0 : snap); const s = await until((q) => ['silence', 'party', 'aim'].includes(q.phase) && q.phase !== 'fly'); if (s.phase !== 'aim') return s; } throw new Error('never landed'); }
try {
  if (name !== 'extras') {
  await page.goto(`${base}?test`); await until((s) => s.phase === 'title'); await shot('1-title');
  await page.click('#startGo'); ok(await page.textContent('#nameError'), 'an empty name is explained');
  await page.fill('#name', 'Satya'); await page.click('#startGo'); await until((s) => s.phase === 'aim'); await page.waitForTimeout(1300); await shot('2-aim');
  await toss(0.08); ok((await state()).phase === 'aim', 'a tiny pull does not throw');
  await toss(0.3, 40); await until((s) => s.phase === 'missed'); await shot('3-miss'); await until((s) => s.phase === 'aim'); ok(true, 'a miss gives the throw back');
  await throwUntilLanded('4-pull'); await until((s) => s.phase === 'party'); await page.waitForTimeout(1100); await shot('5-party');
  const first = (await until((s) => s.phase === 'paper')).me; await page.waitForTimeout(1500); await shot('6-paper');
  ok(first.fate >= 0 && first.appeals === 0, 'the first landing is the official fate');
  await page.click('#again'); await until((s) => s.phase === 'aim'); await page.evaluate(() => dropInto(3)); await until((s) => s.phase === 'party'); await page.waitForTimeout(3300); await shot('7-dead');
  let s = await until((q) => q.phase === 'paper'); await page.waitForTimeout(1300); await shot('8-appeal');
  ok(s.me.fate === first.fate && s.me.appeals === 1, 'an appeal is denied and the official fate stays');
  await page.reload(); s = await until((q) => q.phase === 'paper'); ok(s.me.fate === first.fate && s.me.appeals === 1, 'the fate survives a reload');
  await page.waitForTimeout(1200); await page.click('#friend'); await page.fill('#name', 'Riya'); await shot('9-friend'); await page.click('#startGo'); await until((q) => q.phase === 'aim');
  await page.evaluate(() => dropInto(4)); await until((q) => q.phase === 'party'); await page.waitForTimeout(900); await shot('10-friend-party'); await until((q) => q.phase === 'paper'); await page.waitForTimeout(1300);
  await page.evaluate(() => { navigator.share = undefined; }); await page.click('#share'); await page.waitForTimeout(700);
  const link = (await page.evaluate(() => navigator.clipboard.readText())).match(/http\S+/)[0]; ok(link.includes('#to=Riya&from=Satya&f=4'), `the friend link is right: ${link}`);
  const other = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch }), p2 = await other.newPage(); p2.on('pageerror', (e) => errors.push(e.message));
  await p2.goto(link.replace('#', '?test#')); await p2.waitForSelector('#result:not([hidden])'); await p2.waitForTimeout(1300); await p2.screenshot({ path: `${out}11-link.png` });
  await p2.click('#share'); await p2.waitForTimeout(300); ok((await p2.textContent('#hint')).includes('throw Satya'), 'the friend can throw back');
  } else {
    await page.goto(`${base}?test`); await until((s) => s.phase === 'title');
    await page.evaluate(() => localStorage.setItem('predict-2027', JSON.stringify({ name: 'Satya', fate: 3, headline: 0, appeals: 4 }))); await page.reload(); await until((q) => q.phase === 'paper'); await page.waitForTimeout(1300); await shot('12-dead-paper');
    await page.click('#again'); await until((q) => q.phase === 'aim'); await page.waitForTimeout(300); await shot('13-three-coffins');
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowLeft'); for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowDown'); await page.keyboard.press('Space'); ok((await state()).phase === 'fly', 'keyboard throws work');
    for (let i = 0; i < 400; i++) { const q = await state(); if (q.pulling >= 0 && q.ball) { await page.waitForTimeout(130); await shot('14-coffin-grab'); break; } await page.waitForTimeout(15); }
    await page.evaluate(() => { localStorage.setItem('predict-2027', JSON.stringify({ name: 'Satya', fate: 4, headline: 1, appeals: 0 })); }); await page.reload(); await until((q) => q.phase === 'paper'); await page.waitForTimeout(1300); await shot('15-wrap');
    await page.click('#again'); await until((q) => q.phase === 'aim'); await page.evaluate(() => balanceOn(3)); await until((q) => q.ball?.mode === 'teeter'); await page.waitForTimeout(600); await shot('16-wobble');
    ok((await until((q) => q.phase === 'silence')).tried >= 2, 'the wobble ends in a column'); await until((q) => q.phase === 'party'); await page.waitForTimeout(1600); await page.mouse.click(300, 300); ok((await state()).phase === 'paper', 'the party can be skipped');
  }
  const fps = await page.evaluate(() => new Promise((r) => { let n = 0; const t = performance.now(); const f = () => { n++; performance.now() - t < 1500 ? requestAnimationFrame(f) : r(Math.round(n / 1.5)); }; f(); }));
  ok(!errors.length, `no browser errors, ${fps} fps`); console.log(`${name}: PASS`);
} catch (e) { await shot('failed'); console.log(`${name}: FAIL ${e.message}`, errors); process.exitCode = 1; } finally { await browser.close(); }
