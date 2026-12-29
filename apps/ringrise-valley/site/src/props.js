// Things that sit on the land: water, bridges, vineyards, hay bales, boulders and loose stones.
import * as THREE from 'three';
import {rng,N,S,HALF,lerp} from './field.js';
import {LAKE,river,bridges,lakeRadius} from './land.js';

const inst=(g,m,n)=>{const o=new THREE.InstancedMesh(g,m,n);o.frustumCulled=false;return o};
const buf=(g,o)=>{for(const k in o)g.setAttribute(k,new THREE.Float32BufferAttribute(o[k][0],o[k][1]));return g};

export function addWater({scene,mat,COMMON,SKY,meteor}){
 const p=[],f=[],ix=[];
 river.forEach((q,i)=>{const a=river[Math.max(i-2,0)],b=river[Math.min(i+2,river.length-1)],l=Math.hypot(b.x-a.x,b.z-a.z)||1,dx=(b.x-a.x)/l,dz=(b.z-a.z)/l,w=q.w+5;
  const inLake=Math.hypot(q.x-LAKE.x,q.z-LAKE.z)<LAKE.r*.8,fall=Math.min(1,(a.y-b.y)/l*9);
  for(const s of[-1,0,1]){p.push(q.x-dz*w*s,q.y,q.z+dx*w*s);f.push(dx,dz,.35+fall)}
  if(i&&!inLake){const o=i*3;for(const k of[0,1])ix.push(o-3+k,o-2+k,o+k,o+k,o-2+k,o+1+k)}});
 const c=p.length/3;p.push(LAKE.x,LAKE.y,LAKE.z);f.push(.5,.3,.12);
 for(let i=0;i<=96;i++){const a=i/96*Math.PI*2,r=lakeRadius(a)+7;p.push(LAKE.x+Math.cos(a)*r,LAKE.y,LAKE.z+Math.sin(a)*r);f.push(.5,.3,.12);if(i)ix.push(c,c+i+1,c+i)}
 const g=buf(new THREE.BufferGeometry(),{position:[p,3],aF:[f,3]});g.setIndex(ix);
 const m=new THREE.Mesh(g,mat('attribute vec3 aF;varying vec3 vW,vF;void main(){vW=position;vF=aF;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
 `${SKY}varying vec3 vW,vF;
 void main(){vec3 v=vW-uCam;float dist=length(v);v/=dist;vec2 p=vW.xz;float depth=vW.y-land(p);if(depth<0.&&dist<400.)discard;
  vec2 fl=normalize(vF.xy);float sp=vF.z;float a=fract(uTime*.22),b=fract(a+.5);
  #define W2(q) (tz((q)*.13)+tz((q).yx*.31+.4)*.6+tz((q)*.83)*.28*smoothstep(60.,8.,dist)-.94)
  vec4 w=mix(W2(p-fl*sp*a*5.),W2(p+3.7-fl*sp*b*5.),abs(a-.5)*2.);
  float am=(.045+.11*sp)*mix(1.,.30,smoothstep(20.,500.,dist));vec3 n=normalize(vec3(w.x*am,1.,w.y*am));
  vec3 r=reflect(v,n);r.y=abs(r.y)+.004;r=normalize(r);float hit=0.,t=2.5;vec2 q;
  for(int i=0;i<18;i++){vec3 P=vW+r*t;q=P.xz;if(max(abs(q.x),abs(q.y))>2980.||P.y>330.)break;if(land(q)+smoothstep(.35,.6,texture2D(tC,luv(q)).r)*9.>P.y){hit=1.;break;}t*=1.42;}
  vec3 c;if(hit>.5){vec4 cv=texture2D(tC,luv(q));vec3 g=mix(vec3(.34,.20,.08),vec3(.05,.055,.03),smoothstep(.35,.6,cv.r));c=fog(g*(vec3(.17,.13,.30)+vec3(1.5,.75,.28)*cv.b*.55),vec3(q.x,vW.y,q.y));}else c=skyCol(r);
  float fr=.05+.95*pow(1.-clamp(-v.y*.9+.02,0.,1.),4.);vec3 body=vec3(.030,.040,.070)+horizon(v)*.05;
  c=mix(body,c,clamp(fr*1.05,.10,.96));
  for(int i=0;i<8;i++){vec3 l=normalize(uLP[i].xyz-vW);c+=uLC[i]*pow(max(dot(r,l),0.),70.)*.45;}
  float foam=smoothstep(.16,.02,depth+w.z*.10)*.30+smoothstep(.55,1.1,sp)*smoothstep(.25,.75,w.x+w.y+.35)*.35;c+=vec3(.55,.42,.70)*foam*.5;
  float al=max(smoothstep(0.,1.0,depth)*.92,fr*.95)*smoothstep(0.,.10,depth+(dist>400.?1.:0.));gl_FragColor=vec4(fog(c,vW),clamp(al+foam*.4,0.,1.));}`,
  {uniforms:meteor,transparent:true,side:THREE.DoubleSide}));
 m.frustumCulled=false;m.renderOrder=2;scene.add(m);
}

const STONE=(COMMON,vert,extra='')=>[`${COMMON}varying vec3 vW,vN,vL;varying float vV,vT;${extra}void main(){vec4 w=instanceMatrix*vec4(position,1.);vW=w.xyz;vL=position*length(instanceMatrix[0].xyz);mat3 m=mat3(instanceMatrix);vN=normalize(m*(normal/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))));vec2 u=luv(instanceMatrix[3].xz);vV=texture2D(tC,u).b;vT=h21(instanceMatrix[3].xz);gl_Position=projectionMatrix*viewMatrix*w;}`,vert];

export function addBridges({scene,mat,COMMON}){
 const [vs]=STONE(COMMON);
 const m=mat(vs,`${COMMON}varying vec3 vW,vN,vL;varying float vV,vT;void main(){vec3 n=normalize(vN);float up=smoothstep(.6,.85,n.y),dist=length(vW-uCam);
  vec2 u=abs(vL.z)>2.29||abs(n.y)<.5?vL.xy:vL.xz;float row=floor(u.y/.34);vec2 q=vec2(u.x/.62+.5*mod(row,2.)+h21(vec2(row,3.))*.3,u.y/.34),f=abs(fract(q)-.5);float id=h21(floor(q)),k=smoothstep(90.,15.,dist);
  float joint=smoothstep(.40,.48,max(f.x*1.02,f.y))*k;vec3 a=mix(vec3(.36,.28,.23),vec3(.52,.41,.33),id)*(.7+.5*tz(u*.35).z);a=mix(a,vec3(.17,.13,.12),joint*(1.-up)*.8);a=mix(a,vec3(.16,.16,.07),smoothstep(.5,.75,tz(u*.13).x)*.5);
  a=mix(a,vec3(.56,.43,.335)*(.6+.5*td(vW.xz).b),up*step(abs(vL.z),1.95));n=normalize(n+(tz(u*.7).xyz-.5)*.35*k);
  gl_FragColor=vec4(fog(shade(a,n,vW,vV*(dist<200.?treeShadow(vW+n*.25):1.),.95),vW),1.);}`,{side:THREE.DoubleSide});
 for(const b of bridges){const h=b.l/2,top=u=>lerp(b.y0,b.y1,u)+b.rise*Math.sin(u*Math.PI)**1.3,base=Math.min(b.y0,b.y1)-3.5,sp=Math.max(3,(b.l-9)*.40),crown=top(.5)-.7,spring=b.w-.7;
  const s=new THREE.Shape();s.moveTo(-h,base);s.lineTo(-sp,base);for(let i=0;i<=18;i++){const a=Math.PI*(1-i/18);s.lineTo(Math.cos(a)*sp,spring+Math.sin(a)*(crown-spring))}s.lineTo(sp,base);s.lineTo(h,base);for(let i=24;i>=0;i--)s.lineTo(-h+i/24*b.l,top(i/24));
  const wall=new THREE.Shape();for(let i=0;i<=24;i++)wall[i?'lineTo':'moveTo'](-h+i/24*b.l,top(i/24)-.2);for(let i=24;i>=0;i--)wall.lineTo(-h+i/24*b.l,top(i/24)+.85);
  const add=(sh,d,z)=>{const g=new THREE.ExtrudeGeometry(sh,{depth:d,bevelEnabled:false,curveSegments:4});g.translate(0,0,z);const o=inst(g,m,1);o.setMatrixAt(0,new THREE.Matrix4().makeRotationY(b.a).setPosition(b.x,0,b.z));o.layers.enable(1);scene.add(o)};
  add(s,4.6,-2.3);add(wall,.36,-2.36);add(wall,.36,2.0)}
}

export function addVines({scene,mat,COMMON},count,span){
 const r=rng(8),p=[],nr=[],uv=[],k=[],ix=[],quad=(c,A,B,n,t)=>{const o=p.length/3;for(const[x,y]of[[-1,-1],[1,-1],[1,1],[-1,1]]){p.push(c[0]+A[0]*x+B[0]*y,c[1]+A[1]*x+B[1]*y,c[2]+A[2]*x+B[2]*y);nr.push(...n);uv.push(x*.5+.5,y*.5+.5);k.push(t)}ix.push(o,o+1,o+2,o,o+2,o+3)};
 quad([0,.45,0],[.016,0,0],[0,.5,0],[0,0,1],0);quad([0,.45,0],[0,0,.016],[0,.5,0],[1,0,0],0);quad([.55,.85,0],[.014,0,.012],[0,.95,0],[0,0,1],0);
 for(let i=0;i<22;i++){const y=.72+r()*.95,x=(r()-.5)*1.9,z=(r()-.5)*.42,s=.18+r()*.15,a=r()*6.28,side=z>0?1:-1;quad([x,y,z],[Math.cos(a)*s,Math.sin(a)*s*.7,(r()-.5)*.25],[-Math.sin(a)*s*.7,Math.cos(a)*s,(r()-.5)*.3],[(r()-.5)*.6,.55*(y-.7),side],1)}
 const g=buf(new THREE.InstancedBufferGeometry(),{position:[p,3],normal:[nr,3],uv:[uv,2],aK:[k,1]});g.setIndex(ix);
 const d=new Float32Array(count*4).map(()=>r());g.setAttribute('aR',new THREE.InstancedBufferAttribute(d,4));g.instanceCount=count;
 const m=new THREE.Mesh(g,mat(`${COMMON}attribute vec4 aR;attribute float aK;varying vec3 vW,vN;varying vec2 vU;varying float vK,vV,vT;
 void main(){const float SP=${span}.;vec2 c=aR.xy*SP;c=uCam.xz+mod(c-uCam.xz+SP*.5,SP)-SP*.5;Soil o=soil(c,texture2D(tC,luv(c)),texture2D(tC2,luv(c)),99.);float ok=step(2.5,o.kind);
  for(int i=0;i<2;i++){c+=o.dir*((floor(o.s/2.6)+.5)*2.6-o.s);vec2 u=luv(c);vec4 nn=texture2D(tNr,u);o=soil(c,texture2D(tC,u),texture2D(tC2,u),nn.w);}
  ok*=step(2.5,o.kind)*step(o.wild,.3)*step(o.wood,.3)*step(9.,o.shore)*step(.05,o.edge)*step(.945,normalize(texture2D(tNr,luv(c)).xyz).y);if(aK<.5&&aR.w>.36&&aR.w<.86)ok=0.;float y=land(c),d=distance(vec3(c.x,y,c.y),uCam);
  float s=ok*smoothstep(.9,2.4,d)*(.85+.35*aR.z)*(1.-smoothstep(SP*.40,SP*.5,d));vec2 t=vec2(-o.dir.y,o.dir.x)*(aR.w<.5?-1.:1.);vec3 q=position*s;q.xz*=1.+d*.006;
  if(aK>.5)q+=.018*sin(uTime*2.+position.zxy*30.+c.x);vW=vec3(c.x,y+.05,c.y)+vec3(t.x*q.x-t.y*q.z,q.y,t.y*q.x+t.x*q.z);vN=normalize(vec3(t.x*normal.x-t.y*normal.z,normal.y+.25,t.y*normal.x+t.x*normal.z));
  vU=uv;vK=aK;vT=aR.z;vV=texture2D(tC,luv(c)).b*treeShadow(vW+vec3(0.,.4,0.));gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}`,
 `${COMMON}uniform sampler2D tLf;varying vec3 vW,vN;varying vec2 vU;varying float vK,vV,vT;void main(){vec3 a=vec3(.12,.08,.055),n=normalize(vN);float l=1.;
  if(vK>.5){vec4 t=texture2D(tLf,vU);float m=max(length(dFdx(vU)),length(dFdy(vU)))*256.;if(t.a*(1.+log2(max(m,1.))*.35)<.42)discard;l=(.25+t.r*.9)*(.45+.9*tz(vW.xz*.9+vW.y*.7).z)*mix(.6,1.1,smoothstep(-.2,.9,vN.y));a=mix(vec3(.060,.085,.032),vec3(.115,.088,.034),vT*vT);if(!gl_FrontFacing)n=mix(n,-n,.35);}
  vec3 v=normalize(vW-uCam),c=shade(a*l,normalize(n),vW,vV,.85);c+=a*l*vec3(.9,.5,1.1)*pow(max(dot(v,GLOW),0.),4.)*.8;gl_FragColor=vec4(fog(c,vW),1.);}`,{side:THREE.DoubleSide}));
 m.frustumCulled=false;scene.add(m);return m;
}

export function addBales({scene,mat,COMMON},bales){
 const g=new THREE.CylinderGeometry(.75,.75,1.35,16,1);g.rotateX(Math.PI/2);const [vs]=STONE(COMMON);
 const o=inst(g,mat(vs,`${COMMON}varying vec3 vW,vN,vL;varying float vV,vT;void main(){vec3 n=normalize(vN);float dist=length(vW-uCam),r=length(vL.xy),k=smoothstep(60.,5.,dist),end=step(.664,abs(vL.z)),an=atan(vL.y,vL.x);
  vec3 a=vec3(.60,.39,.165)*(.8+.35*vT);float l=end>.5?.62+.5*abs(sin(r*24.+an)):.70+.45*td(vec2(an*1.1,vL.z)*1.5).r;l=mix(.9,l,k);l*=end>.5?1.:1.-.35*smoothstep(.93,1.,abs(sin(vL.z*9.)))*k;
  l*=.55+.45*smoothstep(-.75,-.2,vL.y);n=normalize(n+(tz(vL.xy*2.+vL.z).xyz-.5)*.6*k);gl_FragColor=vec4(fog(shade(a*l,n,vW,vV*(dist<200.?treeShadow(vW+n*.15):1.),1.),vW),1.);}`),bales.length);
 const m=new THREE.Matrix4(),e=new THREE.Euler(),q=new THREE.Quaternion();bales.forEach((b,i)=>o.setMatrixAt(i,m.compose(new THREE.Vector3(b.x,b.y+.66*b.s,b.z),q.setFromEuler(e.set(0,b.a,0)),new THREE.Vector3(b.s,b.s,b.s))));
 o.layers.enable(1);scene.add(o);
}

const ROCK=`vec3 w=pow(abs(n),vec3(4.));w/=w.x+w.y+w.z;vec4 b=tz(vW.zy*.21)*w.x+tz(vW.xz*.21)*w.y+tz(vW.xy*.21)*w.z,f=tz(vW.zy*.9)*w.x+tz(vW.xz*.9)*w.y+tz(vW.xy*.9)*w.z;
  vec3 a=mix(vec3(.25,.195,.175),vec3(.50,.405,.345),b.z*.6+vT*.4)*(.55+.75*f.w);a*=1.-.45*smoothstep(.56,.66,b.y);a=mix(a,vec3(.12,.13,.045)*(.6+.8*f.y),smoothstep(.55,.9,n.y+(b.x-.5)*.9)*.75);`;
export function addRocks({scene,mat,COMMON},rocks){
 const [vs]=STONE(COMMON),m=mat(vs,`${COMMON}varying vec3 vW,vN,vL;varying float vV,vT;void main(){vec3 n=normalize(cross(dFdx(vW),dFdy(vW)));if(dot(n,vW-uCam)>0.)n=-n;n=normalize(mix(n,vN,.35));float dist=length(vW-uCam);${ROCK}
  n=normalize(n+(vec3(f.x,f.y,f.z)-.5)*.9*smoothstep(70.,5.,dist));gl_FragColor=vec4(fog(shade(a,n,vW,vV*(dist<200.?treeShadow(vW+n*.3):1.),.62+.38*smoothstep(-.3,.6,vN.y)),vW),1.);}`);
 for(let v=0;v<4;v++){const r=rng(60+v),g=new THREE.IcosahedronGeometry(1,3),p=g.attributes.position,q=new THREE.Vector3(),cut=Array.from({length:15},()=>[new THREE.Vector3(r()-.5,r()-.5,r()-.5).normalize(),.58+r()*.30]);
  // breaking planes knock flat faces into a ball, which reads as fractured stone rather than wax
  for(let i=0;i<p.count;i++){q.fromBufferAttribute(p,i);for(const[n,d]of cut){const h=q.dot(n)-d;if(h>0)q.addScaledVector(n,-h*.96)}q.multiplyScalar(1+.035*Math.sin(q.x*9+v)*Math.sin(q.y*11)*Math.sin(q.z*8));p.setXYZ(i,q.x,q.y,q.z)}
  const n=g.attributes.normal;for(let i=0;i<p.count;i++){q.fromBufferAttribute(p,i).normalize();n.setXYZ(i,q.x,q.y,q.z)}
  const set=rocks.filter((_,i)=>i%4===v),o=inst(g,m,set.length),M=new THREE.Matrix4(),e=new THREE.Euler(),Q=new THREE.Quaternion();
  set.forEach((b,i)=>o.setMatrixAt(i,M.compose(new THREE.Vector3(b.x,b.y,b.z),Q.setFromEuler(e.set(b.b,b.a,0)),new THREE.Vector3(b.s*b.k,b.s*.72,b.s))));o.layers.enable(1);scene.add(o)}
}

/* Loose stones that wrap around the viewer: road edges, shingle, ploughland, bare slopes. */
export function addStones({scene,mat,COMMON},count,span){
 const b=new THREE.IcosahedronGeometry(1,1),r=rng(19),g=new THREE.InstancedBufferGeometry(),p=b.attributes.position;
 for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),k=.8+.35*Math.abs(Math.sin(x*5.1+y*3.3+z*7.7));p.setXYZ(i,x*k,y*k*.6,z*k)}
 g.setAttribute('position',p);g.setAttribute('aR',new THREE.InstancedBufferAttribute(new Float32Array(count*4).map(()=>r()),4));g.instanceCount=count;
 const m=new THREE.Mesh(g,mat(`${COMMON}attribute vec4 aR;varying vec3 vW,vN;varying float vV,vT;void main(){const float SP=${span}.;vec2 c=aR.xy*SP;c=uCam.xz+mod(c-uCam.xz+SP*.5,SP)-SP*.5;vec2 u=luv(c);vec4 nn=texture2D(tNr,u);Soil o=soil(c,texture2D(tC,u),texture2D(tC2,u),nn.w);
  float q=abs(o.rd),w=smoothstep(1.9,2.4,q)*smoothstep(4.2,2.8,q)*.55;w=max(w,smoothstep(3.,1.,o.shore)*.95);w=max(w,step(1.5,o.kind)*step(o.kind,2.5)*.10);w=max(w,smoothstep(.955,.91,normalize(nn.xyz).y)*.6);w=max(w,o.wild*.06);w*=1.-o.wood*.85;
  float y=land(c),d=distance(vec3(c.x,y,c.y),uCam),s=step(aR.w,w)*(.035+.20*pow(aR.z,4.)+.20*pow(aR.z,3.)*smoothstep(3.,.5,o.shore))*(1.-smoothstep(SP*.36,SP*.5,d));
  float a=aR.z*50.;vec3 v=position*s;v.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*v.xz;v.x*=.8+.6*fract(aR.w*50.);vW=vec3(c.x,y+relief(c,o)+s*.12,c.y)+v;vN=normalize(vW-vec3(c.x,vW.y-v.y,c.y)+1e-5);vV=texture2D(tC,u).b*treeShadow(vW+vec3(0.,.2,0.));vT=fract(aR.z*77.);gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}`,
 `${COMMON}varying vec3 vW,vN;varying float vV,vT;void main(){vec3 n=normalize(cross(dFdx(vW),dFdy(vW)));if(dot(n,vW-uCam)>0.)n=-n;n=normalize(mix(n,vN,.4));vec3 a=mix(vec3(.24,.19,.17),vec3(.52,.42,.36),vT)*(.7+.5*tz(vW.xz*2.+vW.y).z);gl_FragColor=vec4(fog(shade(a,n,vW,vV,.85),vW),1.);}`));
 m.frustumCulled=false;scene.add(m);return m;
}
