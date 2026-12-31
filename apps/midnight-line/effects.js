import {clamp} from './flight.mjs'
import {randomSource} from './universe.js'
const rng=randomSource(441)
const seeds=Array.from({length:550},()=>[rng(),rng(),rng(),rng()])
const tau=2*Math.PI
const c=document.querySelector('#effects').getContext('2d')
let w,h,t,small,reduced,history=[],bursts=[],notice,contact
const gold='#ffbd41'
function line(x,y,X,Y,col,width=1){
 c.strokeStyle=col;c.lineWidth=width
 c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke()
}
function halo(x,y,r,col,alpha=1){
 const g=c.createRadialGradient(x,y,0,x,y,r)
 g.addColorStop(0,col);g.addColorStop(.22,col+'80');g.addColorStop(1,col+'00')
 c.fillStyle=g;c.globalAlpha*=alpha
 c.fillRect(x-r,y-r,2*r,2*r)
 c.globalAlpha/=alpha
}
function label(text,x,y,size,col='white',spacing=1){
 c.save()
 c.textAlign='center';c.fillStyle=col;c.font='600 '+size+'px Arial'
 c.letterSpacing=spacing+'px'
 c.shadowColor='#000a18';c.shadowBlur=6
 c.fillText(text,x,y,w*.88);c.restore()
}
function trail(s,x,y,lane){
 const home=s.phase==='ready',a=Math.min(w,h)
 const drift=home?.36*w:0
 const path=u=>{
   const sample=history[Math.min(history.length-1,Math.floor(u*31))]??s.x
   return [x+(sample-s.x)*lane*h*u-drift*(u**1.55+.065*Math.sin(5*u))+a*.014*Math.sin(u*7+t)*u,y+u*h*.36]
 }
 c.save();c.globalCompositeOperation='lighter'
 c.lineCap='round'
 function filament(width,col,offset=0,phase=0){
  c.beginPath()
  for(let j=0;j<=40;j++){
    const u=j/40,[X,Y]=path(u)
    c.lineTo(X+a*offset*Math.sin(phase+u*6+t*.8)*u,Y)
  }
  c.lineWidth=width*a;c.strokeStyle=col;c.stroke()
 }
 filament(.076,'#ff620009');filament(.037,'#ff74001b');filament(.018,'#ff77004a')
 for(let i=0;i<14;i++)filament(.0012,'#ff941861',.009+i*.002,i*2)
 filament(.007,'#ffab30');filament(.0025,'#fff9cd')
 for(let i=0;i<(small?95:300);i++){
   const [a1,b,l,m]=seeds[i],u=(a1+t*(.45+l*.55))%1
   const [X,Y]=path(u),spread=(b-.5)*a*u*(.08+m*.23)
   c.globalAlpha=.86*(1-u*.68)
   line(X+spread,Y,X+spread*(1+.025*l)-drift*.014*u,Y+h*.008*l,'#ffb844',.4+1.7*l)
 }
 c.globalAlpha=1
 halo(x,y,a*.132,'#ff790f',.65);halo(x,y,a*.057,gold)
 halo(x,y,a*.022,'#fffbd5')
 c.translate(x,y)
 c.scale(1,.043);halo(0,0,a*.135,'#ffcf79',.9)
 c.restore()
}
function stars(s){
 if(reduced)return
 const speed=s.modifier>0?2:1
 for(let i=0;i<(small?40:110);i++){
   const [k,b,a,l]=seeds[i],u=(k+s.p*1.82+t*.07)%1
   const dx=Math.cos(b*tau)*w*.73,dy=Math.sin(b*tau)*h*.67
   const x=w*.5+dx*u,y=h*.52+dy*u
   c.globalAlpha=u*u*.51
   line(x,y,x+dx*l*u*.055*speed,y+dy*l*u*.055*speed,a>.55?'#a6dcff':'#ffcf6a',1)
 }
 c.globalAlpha=1
}
function target({e,d,x,y,r},lane,s){
 const type=e.type,boost=type==='boost'
 const color=boost?'#5bffcf':type?'#ff8e91':'#ffdd8a'
 c.save()
 if(!type){
   // Lead the player to the point where this gate will cross the flight line.
   const X=w/2+e.x*lane*h,Y=h*.756
   const aligned=Math.abs(s.x-e.x)<.21
   const col=aligned?'#ffe39f':'#fff4d3'
   c.globalAlpha=.55
   c.setLineDash([2,6])
   line(x,y,X,Y,col,1.5)
   c.setLineDash([])
   c.globalAlpha=.95
   const pad=lane*h*.21
   for(const edge of [-1,1]){
     line(X+pad*edge,Y-6,X+pad*edge,Y+6,col,1.5)
     line(X+pad*edge,Y,X+pad*edge-edge*7,Y,col,1.5)
   }
   c.globalAlpha=1
 }
 if(boost){
   c.globalCompositeOperation='lighter'
   for(let i=-30;i<=30;i++){
     const u=i/30,X=x+u*r*1.28,Y=y+Math.sin(4*u+t*3)*r*.19
     const g=c.createLinearGradient(X,Y,X,Y-r*1.5)
     g.addColorStop(0,'#3effbd09');g.addColorStop(.27,'#38ffbbc0');g.addColorStop(1,'#bd54ff00')
     line(X,Y,X,Y-r*(1.4+.31*Math.sin(u*9+t)),g,r*.052)
   }
   halo(x,y,r*1.6,'#16ffbe',.45)
 }else if(type){
   halo(x,y,r*1.35,'#ff1647',.3)
   if(type==='storm'){
     line(x+r*.15,y-r*.43,x-r*.1,y+r*.12,'#f6cfff',2)
     line(x-r*.1,y+r*.12,x+r*.1,y,'white',2)
     line(x+r*.1,y,x-r*.13,y+r*.56,'#ebadff',2)
   }
 }else{
   c.globalCompositeOperation='lighter'
   halo(x,y,r*1.7,'#ff9b0c',.55);halo(x,y,r*.42,'#ffcc43')
   for(let i=0;i<3;i++){
     c.beginPath();c.ellipse(x,y+r*.24,r*(.65+((t+i)*.65)%1),r*.16,0,0,tau)
     c.strokeStyle='#ffce6d88';c.lineWidth=1.4;c.stroke()
   }
 }
 c.restore()
 const size=clamp(h*.021,12,19),text=type?boost?'↑ BOOST':'! DODGE':e.name
 const X=clamp(x,Math.min(w*.32,text.length*size*.35),w-Math.min(w*.32,text.length*size*.35))
 const Y=y-Math.max(h*(type?.055:.125),r*(type?1.1:1.77))
 label(text,X,Y,type?12:size,type?color:'white',type?2:1)
 if(!type){
   line(x-5,Y+9,x,Y+14,color,2);line(x,Y+14,x+5,Y+9,color,2)
 }
}
function fireworks(){
 c.save();c.globalCompositeOperation='lighter'
 bursts=bursts.filter(b=>t-b.start<2.1)
 for(const b of bursts){
   const age=t-b.start
   if(age<-.42)continue
   const X=b.x*w,Y=b.y*h
   if(age<0){
     const f=(age+.42)/.42,x=b.from*w+(X-b.from*w)*f,y=h*.75+(Y-h*.75)*f
     line(x,y,x+(b.from*w-X)*.07,y+(h*.75-Y)*.07,gold,2)
     halo(x,y,12,'#ffbd44');continue
   }
   const a=Math.min(w,h)*b.size
   halo(X,Y,a*.96,b.color,Math.max(.01,(reduced?.13:.5)*Math.exp(-age*3)))
   for(let j=0;j<(small?55:130);j++){
     const [p,q,k,l]=seeds[j+b.offset],theta=p*tau
     const distance=a*(.55+q*.5)*Math.sqrt(1-(2*k-1)**2)
     const dx=Math.cos(theta)*distance,dy=Math.sin(theta)*distance
     const life=age/(1.25+l*.85)
     if(life>=1)continue
     const f=1-Math.exp(-age*2.7),end=1-Math.exp(-Math.max(0,age-.11)*2.7)
     const x=X+dx*f,y=Y+dy*f+a*age*age*.24
     c.globalAlpha=(1-life)*(.8+.2*Math.sin(31*t+theta))
     line(x,y,X+dx*end,Y+dy*end+a*(age-.11)**2*.24,b.color,1.5)
     c.fillStyle='#fffbd7';c.fillRect(x,y,2,2)
   }
   c.globalAlpha=1
 }
 c.restore()
}
export function reset(){
 history=[];bursts=[];notice=contact=null
}
export function signal(e,hit,lane,time){
 if(e.type){contact={start:time,text:e.type==='boost'?'AURORA  •  BOOST':'IMPACT  •  SLOWED'};return}
 notice={e,hit,start:time}
 if(hit)for(let j=0;j<5;j++){
   bursts.push({start:time+.32+j*.135,from:.5+e.x*lane*innerHeight/innerWidth,
     x:[.5,.26,.75,.39,.61][j],y:[.32,.41,.37,.23,.28][j],
     color:['#ffbd3e','#5ae3ff','#ff5b78','#ffb052','#bf88ff'][j],
     size:j===0?.255:.175,offset:j*80})
 }
}
export function paint(s,cues,lane,time,zoom,low,motion,bank){
 w=innerWidth;h=innerHeight;t=time;small=low;reduced=motion
 c.clearRect(0,0,w,h)
 if(s.phase==='end')return [0,0,0]
 const home=s.phase==='ready'
 const x=w*.5+(home?w*.027:s.x*lane*h),y=h*(home?.677:.756)
 history.unshift(s.x);history.length=Math.min(34,history.length)
 c.save()
 c.globalAlpha=1-zoom
 if(!home)stars(s)
 for(const cue of cues)target(cue,lane,s)
 if(notice&&t-notice.start<.85){
   const a=(t-notice.start)/.85
   const X=w*.5+notice.e.x*lane*h*(1+a),Y=h*(.756+a*.36)
   halo(X,Y,h*.19,notice.hit?'#ffab19':'#010615',1-a)
 }
 if(zoom<.99)trail(s,x,y,lane)
 c.restore()
 fireworks()
 let flash=0
 if(notice&&t-notice.start<1.95){
   const {e,hit,start}=notice,a=t-start
   c.save()
   c.globalAlpha=clamp((1.95-a)*3,0,1)
   const size=Math.min(w*.075,h*.062)
   label(e.name,w*.5,h*.27,size,'#ffffff',2)
   label(hit?'2027':'still 2026',w*.5,h*.27+size*.92,size*.64,hit?'#ffdf8f':'#c5d6ed',5)
   c.restore()
   if(hit)flash=(motion?.2:1)*Math.sin(Math.PI*a/1.95)
 }
 if(contact&&t-contact.start<1)label(contact.text,w*.5,h*.86,13,'white',2)
 if(s.phase==='playing'&&s.p<.7)label('Steer through the gold beacons',w*.5,h*.16,clamp(h*.021,13,19))
 return [(x-w/2)/h,-.15,flash]
}


