import {skyline} from './cities.js'
import * as T from 'three'
import {events} from './flight.mjs'
import {randomSource} from './universe.js'
const rng=randomSource(420)
const mat=color=>new T.MeshStandardMaterial({color,metalness:.4,roughness:.55})
const lit=color=>new T.MeshBasicMaterial({color})
function part(group,geo,material,x=0,y=0,z=0){
 const obj=new T.Mesh(geo,material)
 obj.position.set(x,y,z)
 group.add(obj)
 return obj
}
function satellite(){
 const g=new T.Group()
 const gold=mat(0xffbf60),steel=mat(0xd7e5f6)
 part(g,new T.BoxGeometry(.34,.45,.34),gold)
 part(g,new T.BoxGeometry(1.6,.055,.06),steel)
 part(g,new T.CylinderGeometry(.28,.05,.16,16),steel,0,.29)
 part(g,new T.SphereGeometry(.045),lit(0xff4433),0,.44)
 for(const side of [-1,1]){
   part(g,new T.BoxGeometry(.64,.36,.06),steel,side*.59)
   for(let j=0;j<4;j++)part(g,new T.BoxGeometry(.135,.32,.07),mat(0x3153ba),side*(.37+j*.148))
 }
 return g
}
function storm(){
 const g=new T.Group()
 for(let i=0;i<13;i++){
  const m=part(g,new T.DodecahedronGeometry(.2+rng()*.17,1),mat(0x463968),(rng()-.5)*1.42,rng()*.28,rng()*.3)
  m.scale.y=.72
 }
 return g
}
function gate(){
 const g=new T.Group()
 for(let i=0;i<3;i++){
  const ring=part(g,new T.TorusGeometry(.75+i*.16,.015,5,72),lit(i===0?0xfff3ae:0xffb438),0,-.23)
  ring.rotation.x=Math.PI/2
 }
 const beam=part(g,new T.CylinderGeometry(.012,.061,1.7,8),lit(0xffea90),0,.62)
 beam.material.transparent=true
 beam.material.blending=T.AdditiveBlending
 const points=[]
 for(let i=0;i<280;i++){
   const r=rng()**2*1.9,a=rng()*6.28
   points.push(Math.cos(a)*r,-.25+rng()*.044,Math.sin(a)*r)
 }
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
 g.add(new T.Points(geo,new T.PointsMaterial({size:.036,color:0xffcc75})))
 return g
}
export function objects(scene,cam){
 scene.add(new T.HemisphereLight(0xeffaff,0x435bca,2))
 const sun=new T.DirectionalLight(0xffe6ca,3)
 sun.position.set(-3,5,4)
 scene.add(sun)
 const pool={city:gate(),satellite:satellite(),storm:storm(),boost:new T.Group()}
 for(const g of Object.values(pool))scene.add(g)
 const v=new T.Vector3()
 const cache=new Map()
 function city(i){
   if(!cache.has(i)){
     const model=skyline(i)
     model.visible=false
     cache.set(i,model);scene.add(model)
   }
   return cache.get(i)
 }
 city(0)
 let queued=-1
 return (s,lane,time,bank)=>{
   cam.rotation.z=bank
   cam.updateMatrixWorld()
   for(const g of Object.values(pool))g.visible=false
   for(const m of cache.values())m.visible=false
   // Let the last skyline slide under the camera instead of popping off.
   const last=s.results.length-1,age=s.p-last-1+(s.phase==="pullback"?s.t*.42:0)
   if(last>=0&&age<.17&&s.phase!=='end'){
     const m=city(last)
     m.visible=true
     m.position.z=-5+age*14
     m.position.y=-1.59-age*2
     m.children.forEach(part=>part.material.opacity=Math.max(0,(1-age/.17)*(s.results[last]?1:.22)))
   }
   // Prepare the next skyline between frames on the approach.
   const next=s.results.length+1
   if(next<24&&queued!==next&&!cache.has(next)){
     queued=next
     if(window.requestIdleCallback)requestIdleCallback(()=>city(next),{timeout:470})
     else setTimeout(()=>city(next),60)
   }
   const cues=[]
   if(s.phase==='ready'||s.phase==='end'||s.phase==='pullback')return cues
   for(let i=s.index;i<events.length&&events[i].at-s.p<=1;i++){
     const e=events[i],g=pool[e.type||'city']
     const d=e.at-s.p
     const depth=5+d*14
     g.visible=true
     g.position.set(e.x*lane*5,-1.28,-depth)
     g.scale.setScalar(Math.min(1,lane*2.2))
     if(!e.type){
       const m=city(e.at-1),scale=Math.min(1,lane*2.65)
       m.visible=true
       m.position.copy(g.position)
       m.position.y-=.31
       m.scale.set(e.x>0?-scale:scale,scale,scale)
       m.rotation.y=.075*Math.sin(time)
       const alpha=Math.min(1,(1-d)*7)
       m.children.forEach(part=>part.material.opacity=alpha)
     }
     if(e.type==='satellite')g.rotation.set(.21,Math.sin(time)*.5,time*.55)
     if(e.type==='storm')g.rotation.y=time*.45
     v.copy(g.position).project(cam)
     cues.push({e,d,x:(v.x+1)*innerWidth/2,y:(1-v.y)*innerHeight/2,r:innerHeight*lane*.21*5/depth})
   }
   return cues.reverse()
 }
}
