import {shells,finale,meteors} from './celebration.js'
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
function trail(s,x,y,lane,rush){
 const home=s.phase==='ready',a=Math.min(w,h)
 const drift=home?.36*w:0
 const path=u=>{
   const a0=Math.min(history.length-1,u*30),n=Math.floor(a0)
   const sample=history[n]+((history[n+1]??history[n])-history[n])*(a0-n)
   return [x+(sample-s.x)*lane*h*u-drift*(u**1.55+.065*Math.sin(5*u))+a*.029*Math.sin(u*6+t*1.75)*u,y+u*h*.36]
 }
 c.save();c.globalCompositeOperation='lighter'
 c.lineCap='round'
 function filament(width,col,offset=0,phase=0){
  c.beginPath()
  for(let j=0;j<=40;j++){
    const u=j/40,[X,Y]=path(u)
    c.lineTo(X+a*offset*Math.sin(phase+u*8-t*3.7)*u,Y+a*offset*.52*Math.cos(phase+u*8-t*3.7)*u)
  }
  c.lineWidth=width*a;c.strokeStyle=col;c.stroke()
 }
 filament(.076,'#ff620009');filament(.037,'#ff74001b');filament(.018,'#ff77004a')
 for(let i=0;i<12;i++)filament(.0013,'#ff94186a',.009+i*.002,i*2)
 for(let i=0;i<3;i++){
   filament(.011,'#ff79002b',.055+rush*.03,i*2.1)
   filament(.0024,'#ffcb68cb',.055+rush*.03,i*2.1)
   filament(.0011,'#fffce4',.059+rush*.03,i*2.1)
 }
 filament(.007,'#ffab30');filament(.0025,'#fff9cd')
 for(let i=0;i<(small?145:510);i++){
   const [a1,b,l,m]=seeds[i],u=(a1+t*(.45+l*.55))%1
   const [X,Y]=path(u),spread=(b-.5)*a*u*(.1+m*.33)
   c.globalAlpha=.86*(1-u*.68)
   line(X+spread,Y,X+spread*(1+.025*l)-drift*.014*u,Y+h*.008*l,'#ffb844',.4+1.7*l)
 }
 c.globalAlpha=1
 halo(x,y,a*.132,'#ff790f',.65);halo(x,y,a*.057,gold)
 halo(x,y,a*.022,'#fffbd5')
 c.translate(x,y)
 for(let i=0;i<4;i++){
   c.save();c.rotate(.58+i*1.57+t*.3);c.scale(1,.038)
   halo(0,0,a*.045,'#ffcb64',.84);c.restore()
 }
 c.scale(1,.043);halo(0,0,a*.135,'#ffcf79',.9)
 c.restore()
}
function stars(s){
 if(reduced)return
 const speed=s.modifier>0?3:1.5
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
   if(type==='satellite'){
     c.globalCompositeOperation='lighter'
     halo(x+r*.26,y-r*.18,r*.45,'#c9efff',.35+.28*Math.cos(t*5))
   }
   if(type==='storm'){
     c.globalCompositeOperation='lighter'
     const power=reduced?.16:.2+.52*Math.pow(Math.max(0,Math.cos(t*7)),8)
     halo(x,y,r*1.48,'#946aff',power)
     if(power>.44){
       let a=x,b=y
       for(let j=0;j<8;j++){
         const X=x+r*(seeds[j][2]-.5)*.64,Y=y+r*j*.136
         line(a,b,X,Y,'#b2ccff',1.3);a=X;b=Y
       }
     }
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
 if(!type){
   c.save();c.globalCompositeOperation='lighter'
   c.translate(x,y+r*.49);c.scale(1,.11)
   halo(0,0,r*4.4,'#5993ed',.48)
   halo(-r*2,0,r*2.1,'#e49351',.29)
   halo(r*2,0,r*2.1,'#e49351',.29)
   c.restore()
 }
 const size=clamp(h*.021,12,19),text=type?boost?'↑ BOOST':'! DODGE':e.name
 const X=clamp(x,Math.min(w*.32,text.length*size*.35),w-Math.min(w*.32,text.length*size*.35))
 const Y=type?y-Math.max(h*.055,r*1.1):Math.min(h*.443,y-Math.max(h*.123,r*1.8))
 label(text,X,Y,type?12:size,type?color:'white',type?2:1)
 if(!type){
   line(x-5,Y+9,x,Y+14,color,2);line(x,Y+14,x+5,Y+9,color,2)
 }
}
function smoke(X,Y,r,age,col){
 if(small||age<0)return
 for(let i=0;i<9;i++){
   const [u,v,k]=seeds[i]
   halo(X+r*((u-.5)*.88+age*.09),Y+r*(v-.5)*.82,r*(.19+.44*age)*(.5+k),col,.033*Math.max(.01,1-age*.48))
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
   smoke(X,Y,a,age,b.color)
   halo(X,Y,a*.96,b.color,Math.max(.01,(reduced?.13:.5)*Math.exp(-age*3)))
   for(let j=0;j<(small?55:130);j++){
     const [p,q,k,l]=seeds[j+b.offset],theta=p*tau
     const distance=a*(b.ring?1:(.66+q*.43)*Math.sqrt(1-(2*k-1)**2))
     const dx=Math.cos(theta)*distance,dy=Math.sin(theta)*distance
     const life=age/(1.25+l*.85)
     if(life>=1)continue
     const drag=b.willow?2.05:3.15,tail=b.willow?.33:.15
     const f=1-Math.exp(-age*drag),end=1-Math.exp(-Math.max(0,age-tail)*drag)
     const x=X+dx*f,y=Y+dy*f+a*age*age*.24
     c.globalAlpha=(reduced?.46:1)*(1-life)*(.8+.2*Math.sin(31*t+theta))
     const tx=X+dx*end,ty=Y+dy*end+a*Math.max(0,age-tail)**2*.24
     line(x,y,tx,ty,b.color,b.willow?1.6:1.3)
     if(!small){
       line(x,y,tx,ty,b.color+'35',4.2)
       if(j%5===0)halo(x,y,8,b.color,.7)
       if(b.willow&&age>.72&&j%4===0){
         for(let m=0;m<6;m++){
           const r=(age-.72)*a*.107,phi=tau*m/6+p
           line(x+Math.cos(phi)*r,y+Math.sin(phi)*r,x+Math.cos(phi)*r*.6,y+Math.sin(phi)*r*.6,'#ffdb83',1)
         }
       }
     }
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
     x:[.25,.76,.57,.37,.65][j],y:[.29,.32,.18,.39,.36][j],
     ...shells(e,j),size:j===0?.264:j===1?.23:.146,offset:j*80})
 }
}
export function paint(s,cues,lane,time,zoom,low,motion,bank,intro,rush){
 w=innerWidth;h=innerHeight;t=time;small=low;reduced=motion
 c.clearRect(0,0,w,h)
 if(s.phase==='end'||s.phase==='pullback')finale(c,s,w,h,low,motion)
 if(s.phase==='end')return [0,0,0]
 if(!motion&&zoom<.1)meteors(c,w,h,t,halo)
 const home=s.phase==='ready'
 const x=w*.5+(home?w*.027:s.x*lane*h),y=h*(home?.677:.756)
 history.unshift(s.x);history.length=Math.min(34,history.length)
 c.save()
 c.globalAlpha=1-zoom
 if(!home)stars(s)
 if(s.modifier>0&&!motion){
   c.save();c.globalCompositeOperation='lighter'
   c.translate(w*.5,h*.54)
   for(let j=0;j<10;j++){
     const phase=(j*.1+t*1.3)%1
     c.globalAlpha=Math.sin(phase*Math.PI)*Math.min(.37,s.remaining)
     c.lineWidth=1+phase*8;c.strokeStyle=j%2?'#8c54ff':'#29ffc2'
     c.beginPath()
     c.ellipse(0,0,w*(.32+phase*.48),h*(.29+phase*.52),0,0,tau);c.stroke()
   }
   c.restore()
 }
 for(const cue of cues)target(cue,lane,s)
 if(notice&&t-notice.start<.85){
   const a=(t-notice.start)/.85
   const X=w*.5+notice.e.x*lane*h*(1+a),Y=h*(.756+a*.36)
   if(notice.hit&&!motion){
     c.save();c.globalCompositeOperation='lighter'
     c.strokeStyle='#ffcd6b';c.lineWidth=3*(1-a)
     c.globalAlpha=(1-a)**2
     c.beginPath();c.ellipse(X,Y,h*a*.91,h*a*.36,0,0,tau);c.stroke()
     c.restore()
   }
   halo(X,Y,h*.19,notice.hit?'#ffab19':'#010615',1-a)
 }
 if(notice?.hit&&t-notice.start<1.9&&[5,10,19,21].includes(notice.e.at)){
   const lanterns=notice.e.at===10
   c.save();c.globalCompositeOperation='lighter'
   const age=t-notice.start
   c.globalAlpha=Math.sin(age*1.65)*.75
   for(let i=0;i<(low?42:135);i++){
     const [p,u,v,b]=seeds[i]
     const X=w*p+Math.sin(b*31+t*2)*19,Y=h*(lanterns?.7-age*u*.37:v*.43+age*u*.24)
     const color=lanterns?'#ff9b18':notice.e.at===5?'#ff9fc9':['#64ffe0','#ffcc38','#ff629f'][i%3]
     if(lanterns)halo(X,Y,11,color,.72)
     c.fillStyle=color
     c.fillRect(X,Y,1+3*b,lanterns?6:4*Math.cos(t*4+v*9))
   }
   c.restore()
 }
 if(zoom<.99)trail(s,x+intro*w*.31,y+intro*h*.14,lane,rush)
 c.restore()
 fireworks()
 let flash=0
 if(notice&&t-notice.start<1.95){
   const {e,hit,start}=notice,a=t-start
   c.save()
   c.globalAlpha=clamp((1.95-a)*3,0,1)
   const size=Math.min(w*.075,h*.062)
   c.shadowColor='#000616';c.shadowBlur=10
   c.textAlign='center';c.fillStyle='#fff9eb';c.letterSpacing='2px'
   c.font='normal '+size+'px Georgia'
   c.fillText(e.name.toUpperCase(),w*.5,h*.27,w*.91)
   label(hit?'2027':'still 2026',w*.5,h*.27+size*.92,size*.64,hit?'#ffdf8f':'#c5d6ed',5)
   c.restore()
   if(hit)flash=(motion?.2:1)*Math.sin(Math.PI*a/1.95)
 }
 if(contact&&t-contact.start<1)label(contact.text,w*.5,h*.86,13,'white',2)
 if(s.phase==='playing'&&s.p<.7)label('Steer through the gold beacons',w*.5,h*.16,clamp(h*.021,13,19))
 return [(x-w/2)/h,-.15,flash]
}


