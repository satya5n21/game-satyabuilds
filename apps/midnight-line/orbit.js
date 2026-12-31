import * as T from 'three'
import {cities} from './flight.mjs'

// Map successful legs once, following great circles and wrapping the date line.
// Bake the glow instead of testing 24 distances per fragment.
export function orbitMap(){
 const map=document.createElement('canvas')
 map.width=2048;map.height=1024
 const ctx=map.getContext('2d')
 const texture=new T.CanvasTexture(map)
 texture.premultiplyAlpha=true
 texture.wrapS=T.RepeatWrapping
 let key=''
 function draw(results,marks){
   const id=results.join('')
   if(key===id)return
   key=id
   ctx.clearRect(0,0,2048,1024)
   ctx.lineCap='round'
   ctx.lineJoin='round'
   ctx.shadowColor='#ff7b12'
   let prev
   const path=new Path2D()
   cities.forEach(({lat,lon},i)=>{
     if(!results[i])return
     const point=new T.Vector3().copy(marks[i])
     if(prev){
       let last
       for(let j=0;j<=64;j++){
         const p=prev.clone().lerp(point,j/64).normalize()
         const x=1024+Math.atan2(p.x,p.z)*1024/Math.PI
         const y=512-Math.asin(p.y)*1024/Math.PI
         if(!j||Math.abs(last-x)>1024)path.moveTo(x,y)
         else path.lineTo(x,y)
         last=x
       }
     }
     prev=point
   })
   ctx.lineWidth=4;ctx.strokeStyle='#ff8c3055';ctx.shadowBlur=5;ctx.stroke(path)
   ctx.lineWidth=1.5;ctx.strokeStyle='#fff8ad';ctx.shadowBlur=2;ctx.stroke(path)
   cities.forEach(({lat,lon},i)=>{
     if(!results[i])return
     const x=(180+lon)*1024/180,y=(90-lat)*1024/180
     ctx.fillStyle='#ffffe2';ctx.shadowBlur=13
     ctx.beginPath();ctx.arc(x,y,5,0,Math.PI*2);ctx.fill()
   })
   texture.needsUpdate=true
 }
 return {texture,draw}
}
