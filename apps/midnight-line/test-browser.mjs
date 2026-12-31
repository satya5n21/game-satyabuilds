// Run after standalone.mjs. Uses the shared Playwright installation.
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
const {chromium}=createRequire(process.env.USERPROFILE+'/.game-studio/package.json')('playwright')
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
const errors=[]
const out='.playtest/offline/'
await mkdir(out,{recursive:true})
try{
 const page=await browser.newPage({viewport:{width:1024,height:600}})
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 const capture=name=>page.screenshot({path:out+name+'.png'})
 await page.goto(new URL('./dist/MIDNIGHT-LINE.html',import.meta.url).href)
 await page.waitForFunction(()=>document.getElementById('world').width>300)
 console.log('Loaded (ms)',await page.evaluate(()=>performance.now()))
 assert(await page.evaluate(()=>!window.render_game_to_text))
 await capture('open')
 await page.click('#start')
 const started=Date.now()
 await page.waitForFunction(()=>document.querySelector('#score').textContent==='01')
 await page.mouse.move(685,450)
 await page.waitForFunction(()=>document.querySelector('#score').textContent==='02')
 await page.mouse.move(452,450)
 await page.waitForTimeout(780)
 await capture('before-sydney-storm')
 await page.waitForFunction(()=>document.querySelectorAll('.hit,.miss').length===3)
 await page.waitForTimeout(530)
 await capture('aurora')
 await page.waitForFunction(()=>document.querySelectorAll('.hit,.miss').length===4)
 await page.waitForTimeout(620)
 await capture('satellite')
 await page.waitForFunction(()=>document.body.dataset.phase==='end',null,{timeout:155000})
 const score=Number(await page.locator('#score').textContent())
 assert(score>=2&&score<24)
 console.log('Finished',score,'in',(Date.now()-started)/1000,'seconds')
 await capture('end')
 const download=page.waitForEvent('download')
 await page.click('#share')
 await (await download).saveAs(out+'share.png')
 await page.click('#retry')
 assert.equal(await page.locator('#score').textContent(),'00')
 assert.deepEqual(errors,[])
}finally{await browser.close()}

