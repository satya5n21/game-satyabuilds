import * as T from 'three'
import {fresh,advance,clamp} from './flight.mjs'
import {universe} from './universe.js'
import {objects} from './objects.js'
import {paint,signal,reset} from './effects.js'
import * as audio from './audio.js'

const $=id=>document.getElementById(id)
const scene=new T.Scene(),cam=new T.PerspectiveCamera(53.13,1,.1,100)
const renderer=new T.WebGLRenderer({canvas:$('world'),antialias:false,alpha:false})
const earth=universe(scene,renderer),drawObjects=objects(scene,cam)
const motion=matchMedia('(prefers-reduced-motion: reduce)')
const dots=Array.from({length:24},()=>$('route').appendChild(document.createElement('span')))
let s=fresh(),lane,time=0,muted=false,low=navigator.hardwareConcurrency<5,drag=null
let last=performance.now(),cost=0,frames=0
function resize(){
 const w=innerWidth,h=innerHeight
 cam.aspect=w/h;cam.updateProjectionMatrix()
 const scale=Math.min(devicePixelRatio,low?1:1.65,Math.sqrt((low?830000:2600000)/(w*h)))
 renderer.setPixelRatio(scale);renderer.setSize(w,h,false)
 const ratio=Math.min(devicePixelRatio,low?1:2)
 $('effects').width=w*ratio;$('effects').height=h*ratio
 $('effects').getContext('2d').setTransform(ratio,0,0,ratio,0,0)
 lane=Math.min(.52,.39*w/h)
}
resize()
window.addEventListener('resize',resize)
function hud(){
 document.body.dataset.phase=s.phase
 $('score').textContent=String(s.score).padStart(2,'0')
 dots.forEach((dot,i)=>dot.className=i===s.results.length?'active':i<s.results.length?s.results[i]?'hit':'miss':'')
 if(s.phase==='end'){
  document.querySelector('h2').textContent='I brought '+s.score+' of 24 cities into 2027.'
  $('share').textContent='Share card'
 }
}
function start(demo=false){
 if(!muted)audio.enable()
 s=fresh(demo?'demo':'playing')
 reset();hud()
}
function toggle(){
 muted=!muted
 if(!muted)audio.enable()
 audio.mute(muted)
 $('sound').classList.toggle('muted',muted)
 $('sound').setAttribute('aria-pressed',String(!muted))
}
$('sound').onclick=toggle
$('start').onclick=$('retry').onclick=()=>start()
$('demo').onclick=()=>start(true)
const keys=new Set()
window.addEventListener('keydown',e=>{
 if(e.repeat)return
 if(e.code==='KeyD')start(true)
 if(e.code==='KeyR')start()
 if(e.code==='KeyM')toggle()
 if(['ArrowLeft','ArrowRight'].includes(e.code)){
  e.preventDefault()
  if(s.phase!=='playing')start()
  keys.add(e.code)
 }
 if(['Enter','Space'].includes(e.code)&&e.target===document.body&&['ready','end'].includes(s.phase))start()
})
window.addEventListener('keyup',e=>keys.delete(e.code))
window.addEventListener('blur',()=>{keys.clear();drag=null})
document.addEventListener('visibilitychange',()=>{last=performance.now();audio.mute(document.hidden||muted)})
window.addEventListener('pointerdown',e=>{
 if(e.target.closest('button'))return
 if(s.phase==='ready')start()
 if(s.phase==='playing')drag={id:e.pointerId,x:e.clientX,initial:s.x}
})
window.addEventListener('pointermove',e=>{
 if(s.phase!=='playing'||keys.size||e.target.closest('button'))return
 if(e.pointerType==='mouse')s.target=clamp((e.clientX-innerWidth/2)/(lane*innerHeight))
 else if(drag?.id===e.pointerId)s.target=clamp(drag.initial+(e.clientX-drag.x)/(lane*innerHeight*.79))
})
window.onpointercancel=window.onpointerup=()=>drag=null
let sharing=false
$('share').onclick=()=>sharing=true
async function share(){
 const c=document.createElement('canvas'),g=c.getContext('2d')
 c.width=1200;c.height=1200
 const width=1200*innerWidth/innerHeight
 g.fillStyle='#020515';g.fillRect(0,0,1200,1200)
 const scale=Math.max(1,1200/width)
 g.drawImage($('world'),600-width*scale/2,530-474*scale,width*scale,1200*scale)
 g.textAlign='center';g.fillStyle='#ffdb97';g.font='42px Georgia';g.letterSpacing='12px'
 g.fillText('MIDNIGHT LINE',600,96)
 g.fillStyle='#fff';g.font='58px Georgia';g.letterSpacing='0px'
 const text=document.querySelector('h2').textContent
 g.fillText(text,600,1090,1150)
 const blob=await new Promise(resolve=>c.toBlob(resolve))
 const file=new File([blob],'midnight-line.png',{type:'image/png'})
 if(/Android|iPhone|iPad/.test(navigator.userAgent)&&navigator.canShare?.({files:[file]})){
  try{await navigator.share({files:[file],text});return}catch(e){if(e.name==='AbortError')return}
 }
 const a=document.createElement('a')
 a.href=URL.createObjectURL(blob);a.download=file.name;a.click()
 $('share').textContent='Saved PNG'
 setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
function event(e,hit){
 signal(e,hit,lane,time)
 audio.sound(e,hit)
 hud()
}
function loop(now){
 const elapsed=Math.max(0,(now-last)*.001)
 last=now
 if(document.hidden)return
 if(!low&&frames++>15){
  cost+=elapsed
  if(frames>=65){
   if(cost>1.55){low=true;resize()}
   frames=16;cost=0
  }
 }
 const dt=Math.min(.25,elapsed)
 time+=dt
 const phase=s.phase
 const dir=Number(keys.has('ArrowRight'))-Number(keys.has('ArrowLeft'))
 for(let remaining=dt;remaining>0;remaining-=1/120)advance(s,Math.min(remaining,1/120),dir,event)
 if(phase!==s.phase)hud()
 const u=['pullback','end'].includes(s.phase)?clamp((s.t-.6)/2.6,0,1):0
 const zoom=u*u*(3-2*u)
 const bank=motion.matches?0:s.bank*.085*(1-zoom)
 const cues=drawObjects(s,lane,time,bank)
 const flash=paint(s,cues,lane,time,zoom,low,motion.matches,bank)
 earth(s,time,zoom,bank,low,flash)
 renderer.render(scene,cam)
 audio.music(s)
 if(sharing){sharing=false;share().catch(()=>{$('share').textContent='Try again'})}
}
hud()
renderer.setAnimationLoop(loop)
if(import.meta.env.DEV)window.render_game_to_text=()=>JSON.stringify({...s,low})


