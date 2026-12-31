import {randomSource} from './universe.js'
import {clamp} from './flight.mjs'
const rnd=randomSource(712)
const tau=2*Math.PI
const tones=[
 ['#ffc046','#80deff','#ff547e','#ff9541','#ae92ff'],
 ['#fc698d','#ffaff1','#ae79ff','#ff506b','#fffbc0'],
 ['#ffad19','#ffe798','#ff8f28','#ffee9b','#ffc94f'],
 ['#55fff1','#ff5d43','#ffa800','#49fa85','#ec5aff'],
 ['#7eb7ff','#ff355f','#f8fcff','#536dff','#ffe177']
]
export function shells(e,j){
 const palette={3:0,5:1,10:2,13:2,15:2,16:2,17:4,19:3,21:4,24:2}[e.at]??e.at%5
 return {color:tones[palette][j],willow:palette===2||j===0,ring:j===3&&palette!==2}
}
const dust=[]
function numerals(){
 const stencil=document.createElement('canvas')
 stencil.width=420;stencil.height=150
 const g=stencil.getContext('2d')
 g.textAlign='center';g.font='bold 146px Georgia'
 g.fillText('2027',210,124)
 const pixels=g.getImageData(0,0,420,150).data
 for(let y=0;y<150;y+=2)for(let x=0;x<420;x+=2){
   if(pixels[(420*y+x)*4+3]>100)dust.push([x-210+rnd(),y-75+rnd(),rnd(),rnd()*tau])
 }
}
export function finale(c,s,w,h,low,reduced){
 if(!dust.length)numerals()
 const age=s.t-1.82
 if(age<=0)return
 const progress=clamp(age/1.53,0,1)
 const r=Math.min(h*.282,w*.418)
 const cy=h*.425
 const scale=r/273
 const time=reduced?0:s.t
 c.save()
 c.globalCompositeOperation='lighter'
 // Synchronised shells fan out along the globe's rim.
 for(let j=0;j<12;j++){
   const a=j*tau/12+time*.045
   const life=(age+j*.37)%2.8
   if(life>1.5||s.score===0||reduced)continue
   const x=w/2+Math.cos(a)*r*1.1,y=cy+Math.sin(a)*r*1.1
   c.globalAlpha=(1-life/1.5)*.86
   c.strokeStyle=tones[0][j%5]
   c.lineWidth=1.55
   c.beginPath()
   for(let i=0;i<(low?24:58);i++){
     const b=i*2.399,d=r*(.12+.16*Math.sin(i*23)**2)
     const dx=Math.cos(b)*d,dy=Math.sin(b)*d
     for(let k=0;k<2;k++){
       const t=Math.max(0,life-.085*k),f=1-Math.exp(-t*3.1)
       const X=x+dx*f,Y=y+dy*f+t*t*d*.35
       if(k===0)c.moveTo(X,Y);else c.lineTo(X,Y)
     }
   }
   c.stroke()
 }
 c.globalAlpha=progress
 c.translate(w/2,cy+r*.21)
 // Depth-layered golden type, assembled from sparks.
 for(let i=0;i<dust.length;i+=low?2:1){
   const [x,y,z,a]=dust[i]
   const spread=(1-progress)**2
   const depth=1+.05*z+.025*Math.sin(.85*time)
   const X=(x*depth+Math.cos(a+spread)*spread*540)*scale
   const Y=(y+Math.sin(a+spread)*spread*420+z*7)*scale
   const radius=Math.max(1.25,scale*(low?4.8:3.6))
   c.fillStyle=z>.72?'#fff7bc':z>.19?'#ffbb32':'#a7440c'
   c.globalAlpha=progress*(.8+.19*Math.sin(time*4+a))
   c.fillRect(X,Y,radius,radius)
   if(z>.96){
     c.fillStyle='#fffdd5';c.fillRect(X-radius,Y,3*radius,1)
     c.fillRect(X,Y-radius,1,3*radius)
   }
 }
 c.restore()
}
export function meteors(c,w,h,t,halo){
 const a=Math.min(w,h)
 c.save()
 c.globalCompositeOperation='lighter'
 for(let i=0;i<6;i++){
   const f=(t*.57+i*.094)%3.9
   if(f>1)continue
   const x=w*(.86-i*.11)-a*f*.45,y=h*(.04+i*.024)+a*f*.22
   const g=c.createLinearGradient(x,y,x+a*.15,y-a*.073)
   g.addColorStop(0,'#ecffff');g.addColorStop(1,'#50aaff00')
   c.globalAlpha=Math.sin(f*Math.PI)*.74
   c.strokeStyle=g;c.lineWidth=1.3
   c.beginPath();c.moveTo(x,y);c.lineTo(x+a*.15,y-a*.073);c.stroke()
   halo(x,y,8,'#65aaff',.7)
 }
 c.restore()
}
