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
 return (s,lane,time,bank)=>{
   cam.rotation.z=bank
   cam.updateMatrixWorld()
   for(const g of Object.values(pool))g.visible=false
   const cues=[]
   if(s.phase==='ready'||s.phase==='end'||s.phase==='pullback')return cues
   for(let i=s.index;i<events.length&&events[i].at-s.p<=1;i++){
     const e=events[i],g=pool[e.type||'city']
     const d=e.at-s.p
     const depth=5+d*14
     g.visible=true
     g.position.set(e.x*lane*5,-1.28,-depth)
     g.scale.setScalar(Math.min(1,lane*2.2))
     if(e.type==='satellite')g.rotation.set(.21,Math.sin(time)*.5,time*.55)
     if(e.type==='storm')g.rotation.y=time*.45
     v.copy(g.position).project(cam)
     cues.push({e,d,x:(v.x+1)*innerWidth/2,y:(1-v.y)*innerHeight/2,r:innerHeight*lane*.21*5/depth})
   }
   return cues.reverse()
 }
}
