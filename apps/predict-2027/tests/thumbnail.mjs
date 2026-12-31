// Takes the homepage thumbnail during the coffin parade: node tests/thumbnail.mjs, then convert it to site/src/thumbs/predict-2027.webp.
import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage({ viewport: { width: 1280, height: 800 } });
await p.goto('http://127.0.0.1:5196/?test'); await p.waitForSelector('#start:not([hidden])'); await p.fill('#name', '2027'); await p.click('#startGo');
await p.evaluate(() => dropInto(3)); await p.waitForFunction(() => JSON.parse(render_game_to_text()).phase === 'party');
await p.addStyleTag({ content: '#sound,#say{display:none!important}' }); await p.waitForTimeout(3200); await p.screenshot({ path: process.argv[2] }); await b.close();
