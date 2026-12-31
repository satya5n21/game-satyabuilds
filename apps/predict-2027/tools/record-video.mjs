// Records one scene of real gameplay with the game's own sound: node tools/record-video.mjs <1|2|3|4> <out folder>
// Needs the dev server. The throws are chosen (with fixed luck) so that the coffin's best moments appear.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
const scene = Number(process.argv[2]), out = `${process.argv[3]}/scene${scene}`; rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const W = 1200, BAND = 270, H = 1080;
const browser = await chromium.launch({ channel: 'chrome', args: ['--autoplay-policy=no-user-gesture-required', '--hide-scrollbars'] });
const page = await browser.newPage({ viewport: { width: W, height: H + BAND } });
await page.addInitScript(() => {
  if (window === top) return;
  window.__luck = []; window.__headline = 0; const real = Math.random;
  Math.random = () => { const st = new Error().stack; if (/\blanded\b/.test(st)) return window.__headline / 5 + 0.01; if (window.__luck.length && /\blaunch\b|\bstep\b/.test(st)) return window.__luck.shift(); return real(); };
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (d, ...a) {
    if (d instanceof AudioDestinationNode && !window.__rec) {
      const tap = this.context.createMediaStreamDestination(); connect.call(this, tap);
      const r = window.__rec = new MediaRecorder(tap.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 256000 }); window.__chunks = [];
      r.ondataavailable = (e) => window.__chunks.push(e.data); r.onstart = () => { window.__audioStart = Date.now(); }; r.start();
    }
    return connect.call(this, d, ...a);
  };
});
await page.route('**/film.html', (r) => r.fulfill({ contentType: 'text/html', body: `<!doctype html><meta charset=utf-8><link rel=stylesheet href="https://fonts.googleapis.com/css2?family=Lilita+One&display=swap">
<style>*{margin:0;box-sizing:border-box}body{overflow:hidden;background:#fff3dc;font-family:"Lilita One"}#c{height:${BAND}px;display:grid;place-items:center;text-align:center;font-size:82px;line-height:1.02;color:#14123a;padding:10px 50px;border-bottom:10px solid #14123a;text-wrap:balance}
iframe{display:block;border:0;width:${W}px;height:${H}px}#m{position:fixed;left:0;top:0;width:54px;z-index:9;pointer-events:none;transform-origin:8px 6px}#m.d svg{transform:scale(.82)}svg{display:block}
#e{position:fixed;inset:0;background:#ffc93c;display:none;place-content:center;justify-items:center;text-align:center;gap:26px;z-index:20;color:#14123a;font-size:112px;line-height:1}#e small{font-size:52px}#e img{height:420px}#e b{font-weight:400;font-size:56px;background:#14123a;color:#fff3dc;padding:16px 34px 20px;border-radius:20px}</style>
<div id=c></div><iframe src="/?test"></iframe><div id=e></div><div id=m><svg viewBox="0 0 24 30"><path d="M3 2v21l5.500-5 4 9 4-1.800-4-8.700h7.500z" fill="#fff" stroke="#14123a" stroke-width="2.200" stroke-linejoin="round"/></svg></div>
<script>const m=document.getElementById('m');window.at=(x,y,d)=>{m.style.transform='translate('+(x-7)+'px,'+(y-4)+'px)';m.className=d?'d':''};at(900,1000)</script>` }));
const saved = { 2: { name: 'Satya', fate: 3, headline: 0, appeals: 0 }, 3: { name: 'Satya', fate: 3, headline: 0, appeals: 4 } }[scene];
await page.goto('http://127.0.0.1:5196/favicon-none', { waitUntil: 'commit' }).catch(() => {});
await page.evaluate((s) => { localStorage.clear(); if (s) localStorage.setItem('predict-2027', JSON.stringify(s)); }, saved);
await page.goto('http://127.0.0.1:5196/film.html'); const game = page.frames().find((f) => f !== page.mainFrame());
await game.waitForFunction(() => window.render_game_to_text); await game.addStyleTag({ content: '#sound{display:none!important}*{cursor:none!important}' }); await page.waitForTimeout(1600);
const say = (t) => page.evaluate((x) => { document.getElementById('c').textContent = x; }, t), wait = (ms) => page.waitForTimeout(ms);
const phase = (p) => game.waitForFunction((q) => { const s = JSON.parse(render_game_to_text()); return s.phase === q || s.ball?.mode === q; }, p, { polling: 'raf', timeout: 15000 });
let mx = 900, my = 1000;
async function move(x, y, ms = 450, down = false) { const n = Math.round(ms / 16), x0 = mx, y0 = my, t0 = Date.now(); for (let i = 1; i <= n; i++) { const q = i / n, k = q * q * (3 - 2 * q); mx = x0 + (x - x0) * k; my = y0 + (y - y0) * k; await page.mouse.move(mx, my); await page.evaluate(([a, b, d]) => at(a, b, d), [mx, my, down]); const late = t0 + i * 16 - Date.now(); if (late > 0) await wait(late); } }
async function click(sel) { const b = await game.locator(sel).boundingBox(); await move(b.x + b.width * 0.6, b.y + b.height * 0.6); await page.evaluate(([a, c]) => at(a, c, true), [mx, my]); await page.mouse.down(); await wait(90); await page.mouse.up(); await page.evaluate(([a, c]) => at(a, c, false), [mx, my]); }
async function toss(px, py, luck, headline = 0) { const x = 200, y = 700; await move(x, y, 350); await page.mouse.down(); await move(x - px * 0.6, y + py * 0.35, 420, true); await wait(150); await move(x - px, y + py, 520, true); await wait(420); await game.evaluate(([l, h]) => { window.__luck = l; window.__headline = h; }, [luck, headline]); await page.mouse.up(); await page.evaluate(([a, c]) => at(a, c, false), [mx, my]); move(1120, 1290, 700).catch(() => {}); }

const cdp = await page.context().newCDPSession(page), frames = [];
cdp.on('Page.screencastFrame', (f) => { frames.push({ t: f.metadata.timestamp, d: f.data }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
const first = { 1: 'Asked my own game how 2027 goes for me', 2: 'So I appealed', 3: '4 appeals later, they hired more coffins', 4: '' }[scene]; await say(first);
if (scene === 1) await game.click('#name');
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: W, maxHeight: H + BAND, everyNthFrame: 1 }); await wait(250);
if (scene === 1) {
  await page.keyboard.type('Satya', { delay: 110 }); await wait(150); await click('#startGo'); await phase('aim'); await say('Aiming for "travel the world"');
  await toss(72, 150, [0.95, 0.9], 0); await phase('landed'); await say('oh'); await phase('party'); await wait(1500); await say('Grandma is taking it well'); await wait(3300); await page.mouse.click(1120, 1290); await phase('paper'); await say('At least the party was good'); await wait(2100);
} else if (scene === 2) {
  await wait(350); await click('#again'); await phase('aim'); await toss(112, 102, [0.5, 0.1], 0); await phase('teeter'); await say('Married. Lean towards MARRIED.'); await phase('landed'); await say('of course'); await phase('party'); await wait(1900); await page.mouse.click(1120, 1290); await phase('paper'); await say('The judge is WHO'); await wait(2500);
} else if (scene === 3) {
  await wait(300); await click('#again'); await phase('aim'); await wait(500); await toss(72, 148, [0.5, 0.1], 0); await phase('teeter'); await say('this feels personal'); await phase('landed'); await phase('party'); await wait(1900); await say('I have never seen them this happy'); await wait(2300);
} else {
  await page.evaluate(() => { const e = document.getElementById('e'); e.innerHTML = '<img src="/art/coffin.webp"><div>Your turn</div><small>Throw yourself into 2027</small><b>game.satyabuilds.com/predict-2027</b><small>@satya5n21</small>'; e.style.display = 'grid'; document.getElementById('m').style.display = 'none'; }); await wait(2600);
}
await cdp.send('Page.stopScreencast');
const audio = await game.evaluate(() => new Promise((done) => { const r = window.__rec; if (!r) return done(null); r.onstop = async () => { const b = new Uint8Array(await new Blob(window.__chunks).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); done({ data: btoa(s), start: window.__audioStart }); }; r.stop(); }));
const end = JSON.parse(await game.evaluate(() => render_game_to_text())); await browser.close();
let list = ''; frames.forEach((f, i) => { const n = `${String(i).padStart(5, '0')}.jpg`; writeFileSync(`${out}/${n}`, Buffer.from(f.d, 'base64')); list += `file '${n}'\nduration ${Math.max(0.001, (frames[i + 1]?.t ?? f.t + 0.05) - f.t).toFixed(5)}\n`; });
writeFileSync(`${out}/list.txt`, list); if (audio) writeFileSync(`${out}/audio.webm`, Buffer.from(audio.data, 'base64'));
const len = frames.at(-1).t - frames[0].t; writeFileSync(`${out}/meta.json`, JSON.stringify({ seconds: len, audioOffset: audio ? audio.start / 1000 - frames[0].t : 0 }));
console.log(`scene ${scene}: ${len.toFixed(1)}s, ${(frames.length / len).toFixed(0)} fps, audio offset ${audio ? (audio.start / 1000 - frames[0].t).toFixed(2) : 'none'}, tried ${end.tried}, appeals ${end.me?.appeals}`);
