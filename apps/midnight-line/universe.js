import {orbitMap} from './orbit.js'
import * as T from 'three'
import fragmentShader from './earth.glsl?raw'
import {cities,clamp} from './flight.mjs'
export function randomSource(seed){
 return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
}
const rng=randomSource(2027)
function repeat(t){
 t.wrapS=t.wrapT=T.RepeatWrapping
 t.magFilter=T.LinearFilter
 return t
}
function starfield(){
 const c=document.createElement('canvas')
 c.width=c.height=2048
 const ctx=c.getContext('2d')
 ctx.fillStyle='#000';ctx.fillRect(0,0,2048,2048)
 for(let i=0;i<38000;i++){
   const x=rng()*2048,y=rng()*2048,w=.4+rng()**4*2.25
   ctx.fillStyle='rgba(187,218,255,'+(.25+rng()*.74)+')'
   ctx.fillRect(x,y,w,w)
   if(i%390===0){
     const g=ctx.createRadialGradient(x,y,0,x,y,9)
     g.addColorStop(0,'white');g.addColorStop(.17,'#b1dbffc0');g.addColorStop(1,'#448cff00')
     ctx.fillStyle=g;ctx.fillRect(x-9,y-9,18,18)
   }
 }
 return repeat(new T.CanvasTexture(c))
}
function location(lat,lon){
 const a=lat*Math.PI/180,b=lon*Math.PI/180
 return new T.Vector3(Math.cos(a)*Math.sin(b),Math.sin(a),Math.cos(a)*Math.cos(b))
}
export function universe(scene,renderer){
 const noise=repeat(new T.DataTexture(Uint8Array.from({length:65536},()=>rng()*256),256,256,T.RedFormat))
 noise.minFilter=T.LinearFilter
 noise.needsUpdate=true
 const loader=new T.TextureLoader()
 const path=orbitMap()
 const u={flightPath:path.texture,intro:0,finish:0,player:0,rush:0,calm:0,night:repeat(loader.load('./night.webp')),day:repeat(loader.load('./day.webp')),sky:starfield(),noiseMap:noise,
  basis:new T.Matrix3(),aspect:1,time:0,zoom:0,boost:0,home:1,low:0,bank:0,flash:new T.Vector3(),
  marks:cities.map(c=>new T.Vector4(...location(c.lat,c.lon).toArray(),1))}
 const uniforms=Object.fromEntries(Object.entries(u).map(([k,value])=>[k,{value}]))
 // Upgrade the desktop map after the first frame. Keep the small map on phones.
 if(innerWidth>=1100 && renderer.capabilities.maxTextureSize>=8192 && (navigator.deviceMemory??8)>=8){
   setTimeout(()=>loader.load('./detail.webp',map=>{
     const old=uniforms.night.value
     uniforms.night.value=repeat(map)
     old.dispose()
   }),750)
 }
 const mesh=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
   depthTest:false,depthWrite:false,uniforms,fragmentShader,
   vertexShader:'varying vec2 v; void main(){ v=uv;gl_Position=vec4(position.xy,1.,1.); }'
 }))
 mesh.frustumCulled=false
 mesh.renderOrder=-99
 scene.add(mesh)
 const route=[{lat:-34,lon:194},...cities,{lat:34,lon:-122}]
 return (s,time,zoom,bank,low,flash,intro,rush,calm)=>{
   const home=s.phase==='ready'
   for(const [k,value] of Object.entries({aspect:innerWidth/innerHeight,intro,player:s.x*Math.min(.52,.39*innerWidth/innerHeight),rush,calm:+calm,finish:zoom*(.52+.48*clamp((s.t-3)/1.8,0,1)),time,zoom,bank,low:+low,home:+home,boost:+(s.modifier>0)}))uniforms[k].value=value
   const i=Math.min(24,Math.floor(s.p)),a=route[i],b=route[i+1],f=clamp(s.p-i,0,1)
   let lat=home?48:a.lat+(b.lat-a.lat)*f
   let lon=home?11-4*Math.sin(time*.08):a.lon+(b.lon-a.lon)*f
   lon+=zoom*(s.t*6-174)
   lat+=(8-lat)*zoom
   // Screen right is north in flight, east in the final globe view.
   const normal=location(lat,lon),east=location(0,lon+90),north=new T.Vector3().crossVectors(normal,east)
   const angle=zoom*Math.PI/2
   const right=north.clone().multiplyScalar(Math.cos(angle)).addScaledVector(east,Math.sin(angle))
   const forward=new T.Vector3().crossVectors(right,normal)
   const pitch=(1-zoom)*(-.125)
   const up=normal.clone().multiplyScalar(Math.cos(pitch)).addScaledVector(forward,-Math.sin(pitch))
   const down=new T.Vector3().crossVectors(right,up)
   u.basis.set(...right.toArray(),...up.toArray(),...down.toArray()).transpose()
   u.flash.set(...flash)
   if(zoom>0)path.draw(s.results,u.marks)
   if(zoom>0)u.marks.forEach((m,j)=>m.w=s.results[j]?1:-1)
 }
}



