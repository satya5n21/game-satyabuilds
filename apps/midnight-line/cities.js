import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {randomSource} from './universe.js'

// Build miniature illuminated city dioramas once, in local coordinates around the beacon.
// One solid mesh, one wire mesh and one point cloud per skyline.
const accents=[0x67eaff,0xffa058,0x66deff,0xff9b6d,0xff5097,0xff4536,0xed82ff,0x58fadb,0xffb47a,0xff8925,0x51e6cb,0xf9ce93,0xffbc48,0x68edff,0xffaf4d,0xffde8c,0x7bafff,0xfc976a,0x3effb5,0xa4d8ff,0xff579b,0xffb46a,0xc9a0ff,0xff785b]
export function skyline(index){
 const rnd=randomSource(277+index),group=new T.Group(),solids=[],wires=[],colors=[],lights=[],shades=[]
 const accent=accents[index],gold=0xffcf71,ice=0xafeaff,white=0xfffcea
 function edge(a,b,color=accent){
   wires.push(...a,...b)
   const rgb=new T.Color(color).toArray()
   colors.push(...rgb,...rgb)
 }
 function bulb(x,y,z,col=gold){
   lights.push(x,y,z);shades.push(...new T.Color(col).toArray())
 }
 function solid(geo,x,y,z,col=0x0d1937){
   const g=geo.index?geo.toNonIndexed():geo
   g.translate(x,y,z)
   const rgb=new T.Color(col)
   const attr=new T.BufferAttribute(new Float32Array(g.attributes.position.count*3),3)
   for(let i=0;i<attr.count;i++)attr.setXYZ(i,rgb.r,rgb.g,rgb.b)
   g.setAttribute('color',attr)
   solids.push(g)
 }
 function box(x,y,z,w,h,d,col){
   solid(new T.BoxGeometry(w,h,d),x,y+h/2,z,col)
 }
 function hoop(x,y,z,r,col=accent,vertical=false){
   const at=a=>[x+r*Math.cos(a),y+(vertical?r*Math.sin(a):0),z+(vertical?0:r*Math.sin(a))]
   for(let j=0;j<36;j++)edge(at(j*Math.PI/18),at((j+1)*Math.PI/18),col)
 }
 function block(x,y,z,w,h,d,glow){
   box(x,y,z,w,h,d,0x091328)
   const front=z+d*.5+.003
   edge([x-w/2,y+h,front],[x+w/2,y+h,front],glow)
   if(rnd()<.45)edge([x-w*.49,y,front],[x-w*.49,y+h,front],glow)
   for(let j=.03;j<h;j+=.053)for(let i=.02;i<w;i+=.05){
     if(rnd()>.46)bulb(x+i-w/2,y+j,front,rnd()<.6?glow:white)
   }
 }
 for(let j=0;j<128;j++){
   const side=j%2?1:-1,x=side*(.93+rnd()*5.9),z=-.7-rnd()*3
   const height=.06+rnd()**2*(.34+Math.min(1,Math.abs(x-2*side)*.32))
   block(x,0,z,.09+rnd()*.23,height,.3,rnd()<.5?accent:gold)
 }
 for(let j=0;j<1150;j++){
   const x=(rnd()-.5)*13,z=rnd()*3-1
   bulb(x,.015,z,rnd()<.65?gold:accent)
   if(j%15===0)edge([x,0,z],[x,-.015,z+rnd()*.5],0x425072)
 }
 // Landmark faces the open side of the screen.
 const x=2.18
 function spire(h){
   for(let i=0;i<8;i++){
     const y=i*h/10,w=.52*(1-i*.108)
     block(x,y,0,w,h/10,w,i%2?white:accent)
   }
   edge([x,0,.28],[x,h,.28],white)
   bulb(x,h,.28,white)
 }
 function lattice(h){
   const radius=y=>.045+.58*(1-y/h)**3
   for(let j=0;j<24;j++){
     const y=h*j/24,Y=h*(j+1)/24
     for(const side of [-1,1]){
       const pos=(v,k)=>[x+side*radius(v)*k,v,.14*k]
       for(const k of [1,.62])edge(pos(y,k),pos(Y,k),gold)
       edge(pos(y,.62),pos(Y,1));edge(pos(y,1),pos(Y,.62))
     }
   }
   for(const f of [.24,.42,.83]){
     const w=radius(h*f)*2+.15
     box(x,h*f,0,w,.045,.38,accent)
   }
   edge([x,h,0],[x,h+.24,0],white)
 }
 function bridge(){
   const pos=(u,k)=>[x+1.45*u,.31+k*(1-u*u),0]
   for(let i=-24;i<24;i++){
     const u=i/24
     for(const k of [0,.71,.84])edge(pos(u,k),pos(u+1/24,k),k?ice:gold)
     edge(pos(u,0),pos(u,.71),0x7894be)
     edge(pos(u,.71),pos(u+1/24,.84),white)
   }
   for(const d of [-1,1])block(x+d*1.35,0,0,.18,.62,.3,gold)
 }
 switch(index){
 case 0: case 4:
   solid(new T.CylinderGeometry(.038,.13,2.4,12),x,1.2,0,0x374358)
   for(const [y,r] of [[1.55,.28],[1.64,.31],[1.71,.26],[2.03,.14],[2.1,.11]]){
     solid(new T.CylinderGeometry(r,r*.89,.072,24),x,y,0,0x5f667f)
     hoop(x,y+.04,0,r,accent);hoop(x,y-.04,0,r,white)
   }
   edge([x,0,.14],[x,2.83,.14],white);bulb(x,2.83,.14,accent)
   break
 case 2: case 3: bridge();break
 case 5: case 8:
   for(let i=0;i<5;i++){
     const r=.98-i*.15
     solid(new T.CylinderGeometry(.08,r,.34,8),x,.28+i*.35,0,0x632038)
     hoop(x,.12+i*.35,0,r,gold)
   }break
 case 9:
   for(let j=0;j<140;j++){
     const u=rnd()*4-2,y=rnd()**2*2.1
     bulb(x+u,y,-.4,0xff9a23)
   }
   for(const sign of [-1,1])block(x+.42*sign,0,0,.28,.98,.4,gold)
   block(x,.98,0,1.15,.34,.44,gold)
   box(x,1.32,0,.8,.14,.35,0xd98a47)
   break
 case 12: spire(3.3);break
 case 14:
   for(let i=0;i<3;i++){
     const r=[1.18,.94,.63][i],X=x+i*1.13
     solid(new T.ConeGeometry(r,r*1.23,4),X,r*.615,0,0x78421f)
     for(const d of [-1,1])edge([X,1.23*r,0],[X+r*d,0,0],gold)
     edge([X,1.23*r,0],[X,0,r],white)
   }break
 case 15:lattice(2.66);break
 case 16:
   block(x,0,0,.53,1.84,.53,gold)
   solid(new T.ConeGeometry(.41,.73,4),x,2.21,0,0x416371)
   solid(new T.CircleGeometry(.21,32),x,1.54,.282,white)
   hoop(x,1.54,.29,.22,gold,true)
   edge([x,1.54,.3],[x,1.72,.3],0x241833)
   edge([x,1.54,.3],[x-.12,1.54,.3],0x241833)
   hoop(x+1.5,.77,0,.66,ice,true)
   break
 case 18:
   solid(new T.ConeGeometry(.87,1.2,12),x,.6,0,0x164655)
   solid(new T.CylinderGeometry(.08,.2,.74,10),x,1.38,0,white)
   box(x,1.65,0,1.01,.08,.1,white)
   solid(new T.SphereGeometry(.084,10,8),x,1.84,0,white);break
 case 20:
   spire(2.55)
   for(let j=0;j<11;j++)box(x+1+rnd(),rnd(),.1,.23,.15,.01,j%2?accent:ice)
   break
 case 23:
   for(let j=0;j<3;j++){
     const X=x+j*.53,H=1.25+rnd()
     edge([X-.15,0,0],[X,H,0],gold)
     for(let i=0;i<12;i++)edge([X,H,0],[X+Math.sin(i*2)*.4,H+Math.cos(i*2)*.23,.2],0x74eccc)
   }break
 default: spire(1.18+rnd()*.9)
 }
 // Reflect lights in the haze beneath each building.
 const waterline=lights.length
 for(let i=0;i<waterline;i+=9){
   const x=lights[i],y=lights[i+1],z=lights[i+2]
   if(y<.06)continue
   lights.push(x+.045*rnd(),-y*.24,z+.28*y)
   shades.push(shades[i]*.21,shades[i+1]*.32,shades[i+2]*.51)
 }
 // Feather the contact line into the atmosphere, in local space.
 function mist(material){
   material.onBeforeCompile=shader=>{
     shader.vertexShader='varying float elevation;\n'+shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n elevation=position.y;')
     shader.fragmentShader='varying float elevation;\n'+shader.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.a*=smoothstep(-.04,.24,elevation);')
   }
   return material
 }
 const shared={vertexColors:true,transparent:true,depthWrite:false}
 const mesh=new T.Mesh(mergeGeometries(solids),mist(new T.MeshBasicMaterial({...shared,depthWrite:true})))
 group.add(mesh)
 function geometry(points,colors){
   const geo=new T.BufferGeometry()
   geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
   geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
   return geo
 }
 group.add(new T.LineSegments(geometry(wires,colors),mist(new T.LineBasicMaterial(shared))))
 group.add(new T.Points(geometry(lights,shades),new T.PointsMaterial({...shared,size:.03,blending:T.AdditiveBlending})))
 return group
}
