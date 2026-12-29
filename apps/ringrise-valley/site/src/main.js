import * as THREE from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';

import {R,rng,clamp,lerp,sstep,n2,W,N,S,HALF,H,hAt,hfn} from './field.js';
import {LAKE,river,waterDist,flow,shoreAt,waterAt,lakeRadius,shapeBase,erode,carveWater,gradeRoads,bridges,deckAt} from './land.js';
import {addWater,addBridges,addVines,addBales,addRocks,addStones} from './props.js';
import {GROUND,DETAIL,FIELDS} from './ground.glsl.js';
/* ---------- helpers ---------- */
const $=i=>document.getElementById(i), V3=THREE.Vector3;
const D2R=Math.PI/180;
const sph=(az,el)=>new V3(Math.sin(az*D2R)*Math.cos(el*D2R),Math.sin(el*D2R),-Math.cos(az*D2R)*Math.cos(el*D2R));
const touch=matchMedia('(pointer:coarse)').matches, calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
const progress=async(t,f)=>{$('step').textContent=t;$('bar').style.width=f*100+'%';await new Promise(r=>{const c=new MessageChannel;c.port1.onmessage=()=>r();c.port2.postMessage(0)});if(performance.now()-painted>90){await new Promise(r=>setTimeout(r,0));painted=performance.now()}};let painted=0;

/* ---------- world layout ---------- */
const KEY=sph(-112,17), GLOW=sph(48,4), PLANET=sph(21,3.2), MOON=sph(12.6,9.2);
const cover=new Uint8Array(N*N*4),cover2=new Uint8Array(N*N*4),nrm=new Uint16Array(N*N*4),roadSide=new Float32Array(N*N).fill(14);
const covAt=(x,z,c)=>cover[(clamp(Math.round((z+HALF)/S),0,N-1)*N+clamp(Math.round((x+HALF)/S),0,N-1))*4+c]/255;
const woodFn=(x,z,h)=>sstep(.13,.23,n2(x/330+20,z/330)+.45*n2(x/95,z/95+4)-h*.0016)*sstep(110,190,Math.hypot(x,z+20));

const villages=[[400,-640],[-560,-960],[900,-1350],[1480,-1000],[250,-1950],[-1350,-1550],[1950,-1850],[-1900,-650],[-850,720],[900,850],[80,1750],[2150,250],[-2050,1450],[620,-2550]];
const links=[[-1,0],[0,2],[2,3],[2,4],[4,13],[-1,1],[1,5],[1,4],[5,7],[-1,8],[8,10],[-1,9],[9,11],[8,12],[3,6]];
const fields=new Uint8Array(N*N*4),fieldAt=(x,z)=>{const k=(clamp(Math.round((z+HALF)/S),0,N-1)*N+clamp(Math.round((x+HALF)/S),0,N-1))*4;return{kind:Math.hypot(x,z)<150?0:Math.round(fields[k]/85),edge:fields[k+1]/1020}};
const bales=[],rocks=[];
const roads=[],houses=[],lamps=[],trees=[],wisps=[];

async function buildLand(){
 await shapeBase(t=>progress('Raising the hills',.08+.12*t));
 await erode(touch?110000:190000,t=>progress('Letting rain carve the slopes',.20+.16*t));carveWater();
 // villages climb to the nearest hilltop
 for(const v of villages)for(let k=0;k<40;k++){let b=hAt(v[0],v[1]),m=null;
  for(let a=0;a<8;a++){const x=v[0]+Math.cos(a*.785)*14,z=v[1]+Math.sin(a*.785)*14;if(hAt(x,z)>b&&Math.abs(x)<2700&&Math.abs(z)<2700){b=hAt(x,z);m=[x,z]}}
  if(!m)break;v[0]=m[0];v[1]=m[1]}
 // winding gravel roads, stamped as a distance field
 for(const[a,b]of links){const A=a<0?[6,-4]:villages[a],B=villages[b],dx=B[0]-A[0],dz=B[1]-A[1],L=Math.hypot(dx,dz),pts=[];
  for(let d=0;d<=L;d+=2){const t=d/L,e=Math.sin(Math.PI*t),o=e*(95*n2(d/230+a*3.1,b*7.7)+26*Math.sin(d/58+b));let x=A[0]+dx*t-dz/L*o,z=A[1]+dz*t+dx/L*o;
   const lx=x-LAKE.x,lz=z-LAKE.z,q=Math.hypot(lx,lz),m=LAKE.r*1.3+45;if(q<m){x=LAKE.x+lx/q*m;z=LAKE.z+lz/q*m}pts.push([x,z])}
  for(let n=0;n<12;n++)for(let i=1;i<pts.length-1;i++)for(const q of[0,1])pts[i][q]=(pts[i-1][q]+pts[i][q]*2+pts[i+1][q])/4;
  roads.push(pts)}
 gradeRoads(roads);
 // terrain normals, long shadows, woods, drifting light
 for(let j=0;j<N;j++){const z=j*S-HALF;for(let i=0;i<N;i++){const k=j*N+i,x=i*S-HALF,h=H[k];
  let nx=H[j*N+Math.max(i-1,0)]-H[j*N+Math.min(i+1,N-1)],nz=H[Math.max(j-1,0)*N+i]-H[Math.min(j+1,N-1)*N+i],ny=2*S;const l=1/Math.hypot(nx,ny,nz);
  nrm[k*4]=THREE.DataUtils.toHalfFloat(nx*l);nrm[k*4+1]=THREE.DataUtils.toHalfFloat(ny*l);nrm[k*4+2]=THREE.DataUtils.toHalfFloat(nz*l);
  let sh=1;for(let d=14;d<520;d*=1.32){const a=i+Math.round(KEY.x*d/S),b=j+Math.round(KEY.z*d/S);if(a<0||b<0||a>=N||b>=N)break;
   const c=(h+KEY.y*d-H[b*N+a])/d*16+.75;if(c<sh){sh=c;if(sh<=0){sh=0;break}}}
  const near=Math.exp(-(x*x+z*z)/160000),patch=clamp(sstep(-.08,.26,n2(x/620+50,z/620)-x/7000)+near);
  cover[k*4]=woodFn(x,z,h)*sstep(5,14,waterDist[k])*255;cover[k*4+1]=(n2(x/240+9,z/240)*.7+.5)*255;cover[k*4+2]=sh*(.06+.94*patch)*255;cover[k*4+3]=0}
  if(j%96===0)await progress('Letting the last light in',.38+.12*j/N)}
 // roads: a coverage mask, plus the signed distance to the centre line so wheel ruts stay sharp
 const best=new Float32Array(N*N).fill(99);
 for(const p of roads)for(let q=0;q<p.length;q++){const[x,z]=p[q],a=p[Math.max(q-1,0)],b=p[Math.min(q+1,p.length-1)],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1,tx=(b[0]-a[0])/l,tz=(b[1]-a[1])/l,ci=(x+HALF)/S,cj=(z+HALF)/S;
  for(let j=Math.floor(cj)-4;j<=cj+4;j++)for(let i=Math.floor(ci)-4;i<=ci+4;i++){if(i<0||j<0||i>=N||j>=N)continue;const ox=(i-ci)*S,oz=(j-cj)*S,d=Math.hypot(ox,oz),k=j*N+i;
   if(d<best[k]){best[k]=d;roadSide[k]=clamp(tx*oz-tz*ox,-14,14)}}}
 for(let k=0;k<N*N;k++){cover[k*4+3]=clamp(1-best[k]/14)*255;if(best[k]<9)cover[k*4]*=.4;nrm[k*4+3]=THREE.DataUtils.toHalfFloat(roadSide[k])}
 // hollows and crests, damp streaks where water ran, distance to the shore
 const bl=new Float32Array(N*N),tm=new Float32Array(N*N),Q=7,w=1/(2*Q+1);
 for(let j=0;j<N;j++){let a=0;for(let i=-Q;i<=Q;i++)a+=H[j*N+clamp(i,0,N-1)];for(let i=0;i<N;i++){tm[j*N+i]=a*w;a+=H[j*N+Math.min(i+Q+1,N-1)]-H[j*N+Math.max(i-Q,0)]}}
 for(let i=0;i<N;i++){let a=0;for(let j=-Q;j<=Q;j++)a+=tm[clamp(j,0,N-1)*N+i];for(let j=0;j<N;j++){bl[j*N+i]=a*w;a+=tm[Math.min(j+Q+1,N-1)*N+i]-tm[Math.max(j-Q,0)*N+i]}}
 for(let j=1;j<N-1;j++)for(let i=1;i<N-1;i++){const k=j*N+i;cover2[k*4]=clamp(.5+(bl[k]-H[k])/7)*255;let f=0;for(const o of[0,0,1,-1,N,-N])f+=flow[k+o];cover2[k*4+1]=clamp(Math.log2(1+f/6)/5.2-.18)*255;cover2[k*4+2]=clamp((waterDist[k]+4)/32)*255;cover2[k*4+3]=255}
}

function populate(){
 const r=rng(5),free=(x,z,d)=>shoreAt(x,z)>d+2&&houses.every(h=>Math.hypot(h.x-x,h.z-z)>h.r+d);
 villages.forEach(([cx,cz],vi)=>{
  const n=7+(r()*8|0);
  if(vi%2===0)houses.push({x:cx,z:cz,w:6.5,h:19+r()*6,d:6.5,a:r()*3,r:5,tower:1});
  for(let i=0,t=0;i<n&&t<200;t++){const a=r()*6.283,q=14+Math.sqrt(r())*56,x=cx+Math.cos(a)*q,z=cz+Math.sin(a)*q,w=9+r()*7,d=7+r()*3,rad=Math.hypot(w,d)/2;
   if(!free(x,z,rad+2.5)||covAt(x,z,3)>.45)continue;houses.push({x,z,w,h:4.6+(r()*2|0)*2.8,d,a:a+Math.PI/2+(r()-.5)*.5,r:rad,tower:0});i++}
  for(let i=0,t=0;i<11&&t<90;t++){const a=r()*6.283,q=10+r()*46,x=cx+Math.cos(a)*q,z=cz+Math.sin(a)*q;if(!free(x,z,1))continue;lamps.push({x,z,y:hAt(x,z)+3.9});i++}
 });
 // lone farmhouses
 for(let i=0,t=0;i<26&&t<900;t++){const x=(r()-.5)*5200,z=(r()-.5)*5200;if(Math.hypot(x,z)<260||covAt(x,z,0)>.1||covAt(x,z,3)>.2||!free(x,z,90))continue;
  houses.push({x,z,w:14,h:7.4,d:9,a:r()*3,r:8.4,tower:0});lamps.push({x:x+10,z:z+6,y:hAt(x+10,z+6)+3.9});i++;
  for(let k=0;k<7;k++){const a=r()*6.28;trees.push({x:x+Math.cos(a)*(14+r()*8),z:z+Math.sin(a)*(14+r()*8),s:9+r()*7,t:r()<.75?1:0,a:r()*6})}}
 // woods
 const st=touch?20:15;for(let z=-HALF+20;z<HALF-20;z+=st)for(let x=-HALF+20;x<HALF-20;x+=st){const X=x+(r()-.5)*st,Z=z+(r()-.5)*st,w=covAt(X,Z,0);
  if(w>.35&&r()<w*.95&&covAt(X,Z,3)<.3&&free(X,Z,5))trees.push({x:X,z:Z,s:7+r()*7,t:r()<.1?1:0,a:r()*6});
  else if(r()<.0022&&Math.hypot(X,Z)>45&&covAt(X,Z,3)<.2&&free(X,Z,5))trees.push({x:X,z:Z,s:8+r()*5,t:r()<.4?1:0,a:r()*6})}
 // cypress avenues beside the roads
 for(const p of roads)for(let i=24;i<p.length-24;i+=5){if(n2(p[i][0]/170,p[i][1]/170+31)<.02)continue;const dx=p[i+1][0]-p[i][0],dz=p[i+1][1]-p[i][1],l=Math.hypot(dx,dz);
  for(const s of[-1,1]){if(r()<.12)continue;const x=p[i][0]-dz/l*6.2*s,z=p[i][1]+dx/l*6.2*s;if(covAt(x,z,3)<.75&&free(x,z,3))trees.push({x,z,s:10+r()*6,t:1,a:r()*6})}}
 // the cypress group just below the first viewpoint, as in the picture
 for(const[x,z,s,t]of[[-34,-46,12,1],[-30,-50,15,1],[-25,-47,11,1],[-20,-54,13,1],[-38,-55,9,0],[-15,-49,8,0],[-46,-50,10,0],[-10,-57,9,1],[-52,-62,12,0]])trees.push({x,z,s,t,a:r()*6});
 // poplars and willows on the banks, hedgerows along the field edges
 for(let i=10;i<river.length;i+=2){const p=river[i],q=river[Math.min(i+1,river.length-1)],l=Math.hypot(q.x-p.x,q.z-p.z)||1;if(n2(i/22,4.4)<-.02||r()<.45)continue;const o=(r()<.5?-1:1)*(p.w+4+r()*9),x=p.x-(q.z-p.z)/l*o,z=p.z+(q.x-p.x)/l*o;
  if(shoreAt(x,z)>2.5&&covAt(x,z,3)<.3&&free(x,z,0.5))trees.push({x,z,s:7+r()*7,t:r()<.3?1:0,a:r()*6})}
 for(let i=0;i<70;i++){const a=r()*6.283,q=lakeRadius(a)+5+r()*16,x=LAKE.x+Math.cos(a)*q,z=LAKE.z+Math.sin(a)*q;if(n2(a*1.7,2.2)>-.12&&free(x,z,.5))trees.push({x,z,s:6+r()*7,t:r()<.2?1:0,a:r()*6})}
 for(let z=-HALF+40;z<HALF-40;z+=7)for(let x=-HALF+40;x<HALF-40;x+=7){const X=x+(r()-.5)*7,Z=z+(r()-.5)*7,f=fieldAt(X,Z);if(Math.hypot(X,Z)<170)continue;
  if(f.edge<.026&&n2(X/120+7,Z/120)>.02&&r()<(touch?.2:.32)&&covAt(X,Z,3)<.25&&covAt(X,Z,0)<.4&&free(X,Z,2)){const s=2.2+r()*r()*4;trees.push({x:X,z:Z,s,t:0,a:r()*6,sink:.40*s});if(r()<.05)trees.push({x:X+2,z:Z,s:8+r()*5,t:0,a:r()*6})}}
 // bales stand in loose rows across the stubble
 for(let z=-HALF+60;z<HALF-60;z+=30)for(let x=-HALF+60;x<HALF-60;x+=30){const X=x+(r()-.5)*17,Z=z+(r()-.5)*17,f=fieldAt(X,Z);if(f.kind!==1||f.edge<.07||r()<.35||covAt(X,Z,0)>.1||covAt(X,Z,3)>.1||!free(X,Z,4))continue;bales.push({x:X,z:Z,y:hAt(X,Z),s:.95+r()*.2,a:r()*6.28})}
 for(let i=0;i<8;i++){const a=-1.9+i*.21+r()*.1,q=95+r()*45,x=Math.cos(a)*q,z=Math.sin(a)*q;if(covAt(x,z,3)<.1&&free(x,z,3))bales.push({x,z,y:hAt(x,z),s:1.05,a:r()*6})}
 // boulders: washed-out slopes, river banks, and field corners where farmers cleared them
 for(let i=0;i<60000&&rocks.length<(touch?500:1500);i++){const x=(r()-.5)*5700,z=(r()-.5)*5700,sl=Math.hypot(hAt(x+4,z)-hAt(x-4,z),hAt(x,z+4)-hAt(x,z-4))/8,sh=shoreAt(x,z);
  const w=sstep(.24,.40,sl)*.9+(sh>-1.5&&sh<5?.55:0)+(fieldAt(x,z).edge<.02?.03:0);if(r()>w||covAt(x,z,3)>.45||Math.hypot(x,z)<60||houses.some(h=>Math.hypot(h.x-x,h.z-z)<h.r+3))continue;
  const c=1+(r()*3|0);for(let k=0;k<c;k++){const s=(k?.35:.7)+r()*r()*(sl>.3?2.6:1.3),X=x+(k?(r()-.5)*5:0),Z=z+(k?(r()-.5)*5:0);rocks.push({x:X,z:Z,y:hAt(X,Z)+s*.12,s,k:.8+r()*.7,a:r()*6.28,b:(r()-.5)*.5})}}
 for(const t of trees)t.y=hAt(t.x,t.z)-.25-(t.sink||0);
 for(const[x,z]of[[70,-190],[villages[0][0]-24,villages[0][1]+30],[villages[1][0]+20,villages[1][1]-22],[LAKE.x-LAKE.r*.9,LAKE.z+LAKE.r*1.05],[villages[4][0]+24,villages[4][1]],[villages[3][0],villages[3][1]-30],[500,330]])wisps.push({x,z,y:hAt(x,z)+2.4,b:new V3(),p:new V3(x,hAt(x,z)+2.4,z),got:false});
}

/* ---------- shaders ---------- */
const v3=v=>`vec3(${v.x.toFixed(5)},${v.y.toFixed(5)},${v.z.toFixed(5)})`;
const U={uTime:{value:0},uCam:{value:new V3()},tH:{value:null},tNr:{value:null},tC:{value:null},tC2:{value:null},tD:{value:null},uPatch:{value:new THREE.Vector2(1e9,1e9)},tZ:{value:null},tS:{value:null},uSM:{value:new THREE.Matrix4()},
 uLP:{value:Array.from({length:8},()=>new THREE.Vector4())},uLC:{value:Array.from({length:8},()=>new V3())},uPx:{value:800},tCl:{value:null},tMw:{value:null},tLf:{value:null}};
const COMMON=`
uniform float uTime;uniform vec3 uCam;uniform highp sampler2D tH;uniform sampler2D tNr,tC,tC2,tD,tZ,tS;uniform vec2 uPatch;uniform mat4 uSM;uniform vec4 uLP[8];uniform vec3 uLC[8];
const vec3 KEY=${v3(KEY)},GLOW=${v3(GLOW)};
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
vec2 luv(vec2 p){return (p+${HALF}.)/${S.toFixed(6)}/${N}.+.5/${N}.;}
float land(vec2 p){vec2 u=clamp((p+${HALF}.)/${S.toFixed(6)},0.,${N-1}.-.001);ivec2 i=ivec2(u);vec2 f=u-vec2(i);
 return mix(mix(texelFetch(tH,i,0).r,texelFetch(tH,i+ivec2(1,0),0).r,f.x),mix(texelFetch(tH,i+ivec2(0,1),0).r,texelFetch(tH,i+ivec2(1,1),0).r,f.x),f.y);}
vec3 horizon(vec3 d){float a=dot(normalize(d.xz+1e-5),normalize(GLOW.xz))*.5+.5;return mix(vec3(.085,.06,.20),vec3(.50,.215,.54),pow(a,6.))+vec3(.03,.015,.05)*a;}
float haze(vec3 w){vec3 v=w-uCam;float d=length(v),y=v.y/d,b=.016;float k=abs(y)<1e-3?d:(1.-exp(-clamp(d*y*b,-30.,30.)))/(y*b);
 return 1.-exp(-(.00055*exp(-clamp((uCam.y+20.)*b,-1.,20.))*k+.00016*d));}
vec3 fog(vec3 c,vec3 w){return mix(c,horizon(w-uCam)*.68,haze(w));}
float treeShadow(vec3 w){vec4 q=uSM*vec4(w,1.);vec3 p=q.xyz*.5+.5;vec2 e=abs(p.xy-.5);float m=max(e.x,e.y);if(m>.49)return 1.;
 float s=0.;for(int i=0;i<4;i++){vec2 o=vec2(float(i&1)-.5,float(i>>1)-.5)*1.3/2048.;s+=step(p.z-.0016,texture2D(tS,p.xy+o).r);}
 return mix(s*.25,1.,smoothstep(.36,.49,m));}
vec3 lampLight(vec3 w,vec3 n){vec3 c=vec3(0.);for(int i=0;i<8;i++){vec3 l=uLP[i].xyz-w;float d2=dot(l,l);c+=uLC[i]*(max(dot(n,l)/sqrt(d2),0.)*.8+.2)/(1.+d2*.09)*smoothstep(1500.,300.,d2);}return c;}
vec3 shade(vec3 a,vec3 n,vec3 w,float vis,float ao){
 vec3 amb=mix(vec3(.10,.06,.13),vec3(.20,.16,.40),n.y*.5+.5)*ao*(1.08+.85*smoothstep(90.,12.,distance(w,uCam)));
 return a*(amb+vec3(3.5,1.75,.68)*max(dot(n,KEY),0.)*vis+vec3(.46,.22,.70)*max(dot(n,normalize(GLOW+vec3(0.,.25,0.))),0.)*.7*ao+lampLight(w,n));}
${GROUND}`;
const mat=(v,f,o={})=>{const{uniforms,...rest}=o;return new THREE.ShaderMaterial({uniforms:{...U,...uniforms},vertexShader:v,fragmentShader:f,...rest})};

const NOISE3=`
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float n3(vec3 p){vec3 i=floor(p),f=p-i;f=f*f*f*(f*(f*6.-15.)+10.);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p,int o){float a=.5,s=0.;for(int i=0;i<o;i++){s+=a*n3(p);p=p*2.03+vec3(17.1,3.7,9.2);a*=.5;}return s;}
`;
const QUAD='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const EL0=-4,EL1=34; // elevation range of the cloud panorama, degrees

/* Volumetric cloud bank, ray-marched once into a panorama. Distances in km. */
const CLOUDS=`varying vec2 vUv;${NOISE3}
const vec3 L=normalize(vec3(.62,.52,-.12));
float top(float az){ // how high the bank stands, by compass angle
 float t=.75+1.9*fb(vec3(cos(az)*2.6,sin(az)*2.6,4.),3);
 t+=2.5*exp(-pow((az+.03)/.11,2.))+1.0*exp(-pow((az-.33)/.12,2.))+.7*exp(-pow((az-.12)/.08,2.))+.5*exp(-pow((az+.30)/.14,2.));
 return t;}
float dens(vec3 p,float T,int o){float h=p.y/T;if(h<-.05||h>1.25)return 0.;
 vec3 q=p*vec3(.80,.95,.80);float b=0.,a=.56;vec3 r=q;for(int i=0;i<o;i++){float n=n3(r);b+=a*(1.-abs(n*2.-1.)*.95);r=r*2.17+vec3(5.2,1.3,8.1);a*=.40;}
 float low=n3(q*.42+vec3(2.,7.,1.));
 return clamp((b*.92+low*.50-.46-pow(max(h,0.),1.15)*.62)*5.5,0.,1.)*smoothstep(-.05,.10,h);}
void main(){float az=(vUv.x-.5)*6.28318,el=mix(${EL0}.,${EL1}.,vUv.y)*.0174533;
 vec3 d=vec3(sin(az)*cos(el),sin(el),-cos(az)*cos(el));float T=top(az),tr=1.;vec3 c=vec3(0.);
 float glow=pow(max(dot(normalize(d.xz),normalize(vec2(${GLOW.x.toFixed(4)},${GLOW.z.toFixed(4)})))*.5+.5,0.),4.);
 vec3 lit=mix(vec3(1.0,.47,.50),vec3(1.05,.60,.88),glow),sh=mix(vec3(.105,.075,.235),vec3(.33,.19,.50),glow);
 if(d.y>-.03&&d.y<.6){float t=13.+h31(vec3(gl_FragCoord.xy,1.))*.12;
  for(int i=0;i<96;i++){vec3 p=d*t;p.y+=.35;float k=dens(p,T,5);
   if(k>.01){float s=0.;for(int j=1;j<5;j++)s+=dens(p+L*float(j)*float(j)*.11,T,3)*float(j)*.24;
    float hh=clamp(p.y/T,0.,1.);float li=(exp(-s*3.4)*1.25+.16*exp(-s*.5))*(.5+.5*hh);float pw=1.-exp(-k*5.);
    vec3 col=sh*(.42+.62*hh)+lit*li*.72;float a=1.-exp(-k*.12*13.);c+=tr*a*col*mix(.85,1.,pw);tr*=1.-a;if(tr<.01)break;}
   t+=.12;if(p.y>T*1.3)break;}}
 // thin stretched layers, strongest to the left
 vec3 q=vec3(d.x*2.2,el*17.,d.z*2.2);q+=fb(q*1.3,3)*.9;float s=fb(q*vec3(1.,1.,1.)+3.,5),e=el*57.3;
 float left=smoothstep(.12,-.35,az)*smoothstep(-2.6,-1.2,az)+.35;
 float a=smoothstep(.47,.72,s+.06*left)*smoothstep(.5,3.,e)*(1.-smoothstep(7.,14.,e))*min(left,1.);
 float under=smoothstep(.0,.16,fb(q+vec3(0.,-.55,0.)+3.,4)-s+.10);
 vec3 sc=mix(vec3(.17,.10,.31),mix(vec3(.80,.38,.50),vec3(.85,.48,.85),glow),under*.8);
 a*=.85;c+=tr*a*sc;tr*=1.-a;
 float hz=smoothstep(-1.5,3.2,e);gl_FragColor=vec4(c,1.-tr)*mix(.25,1.,hz);}`;

const MILKY=`varying vec2 vUv;${NOISE3}
void main(){float az=(vUv.x-.5)*6.28318,el=vUv.y*1.5708;vec3 d=vec3(sin(az)*cos(el),sin(el),-cos(az)*cos(el));
 vec3 n=normalize(cross(${v3(sph(-6,9))},${v3(sph(-34,42))}));float w=dot(d,n)+(fb(d*3.,4)-.47)*.22;float b=exp(-w*w*32.),core=exp(-w*w*170.);
 float f=fb(d*6.+fb(d*5.,3)*1.5,6),g=fb(d*14.+2.,5);float dust=smoothstep(.42,.62,fb(d*8.+7.,5))*core;
 vec3 c=vec3(.13,.075,.26)*b*smoothstep(.25,.75,f)*1.7+vec3(.36,.15,.42)*core*smoothstep(.36,.72,f)+vec3(.15,.10,.32)*b*pow(g,3.)*2.2;
 c*=1.-dust*.65;c+=vec3(.06,.03,.10)*smoothstep(.45,.8,fb(d*2.3+11.,4));gl_FragColor=vec4(c,1.);}`;

const pe1=new V3().crossVectors(PLANET,new V3(0,1,0)).normalize(),pe2=new V3().crossVectors(pe1,PLANET);
const me1=new V3().crossVectors(MOON,new V3(0,1,0)).normalize(),me2=new V3().crossVectors(me1,MOON);
const SKY=`${COMMON}uniform sampler2D tCl,tMw;uniform vec4 uMt;uniform vec3 uMa,uMb;
vec3 skyCol(vec3 d){float el=asin(clamp(d.y,-1.,1.)),az=atan(d.x,-d.z),e=max(d.y,0.);
 float g=dot(normalize(d.xz+1e-5),normalize(GLOW.xz))*.5+.5;
 vec3 hz=horizon(d),mid=mix(vec3(.036,.026,.125),vec3(.145,.07,.31),pow(g,3.)),zen=vec3(.017,.012,.072);
 vec3 c=mix(hz,mid,smoothstep(0.,.23,e));c=mix(c,zen,smoothstep(.14,.80,e));
 float gl=max(dot(d,GLOW),0.);c+=vec3(.75,.36,.72)*pow(gl,26.)*.34+vec3(.25,.10,.32)*pow(gl,6.)*.22;
 vec2 su=vec2(az/6.28318+.5,clamp(el/1.5708,.0,.998));vec3 stars=texture2D(tMw,su).rgb*smoothstep(0.,.18,e);
 float ex=smoothstep(-.01,.16,e)*.85+.15; // haze thins the planet close to the horizon
 float f=dot(d,${v3(PLANET)});
 if(f>.05){vec2 q=vec2(dot(d,${v3(pe1)}),dot(d,${v3(pe2)}))/f/.335;float r=length(q);
  vec3 sl=normalize(vec3(.83,.42,-.36));float aa=fwidth(r)+.0004,disc=1.-smoothstep(1.-aa,1.,r);
  vec3 body=vec3(0.);
  if(r<1.){vec3 n=vec3(q,sqrt(max(1.-r*r,0.)));vec3 m=vec3(n.x*.8+n.y*.6,n.y*.8-n.x*.6,n.z);
   vec4 a=tz(m.xy*.42+.3),b=tz(m.xy*vec2(1.3,.75)+a.xy*.28);float l=dot(n,sl);
   float day=smoothstep(.06,.98,l);float swirl=smoothstep(.46,.74,b.x*.6+a.y*.5);
   vec3 sf=mix(vec3(.58,.30,.72),vec3(1.0,.70,.93),swirl);body=sf*day*1.2;
   float rim=pow(1.-n.z,3.);body+=vec3(.95,.60,1.)*rim*smoothstep(-.35,.75,l)*.7;
   body+=vec3(.20,.25,.85)*pow(1.-n.z,5.)*smoothstep(-.95,.2,l)*.8;
   body+=vec3(.022,.016,.075)*(.6+b.y);
   c=mix(c,c*.72+vec3(.012,.008,.05),disc);stars*=1.-disc*.96;}
  float ha=max(r-1.,0.);float side=smoothstep(-.8,.95,dot(q/max(r,.001),normalize(sl.xy)));
  float halo=(exp(-ha*18.)*.38+exp(-ha*4.)*.09)*side*(1.-disc);
  vec3 pl=body*disc+mix(vec3(.30,.34,1.),vec3(.98,.55,.95),side)*halo;
  // rings: an inclined annulus, front half over the disc, back half behind it
  vec2 M=vec2(.669,.743),K=vec2(.743,-.669);float u=dot(q,M),v=dot(q,K)/.30,rr=length(vec2(u,v)),fw=fwidth(rr);
  float ring=0.;vec3 rc=vec3(0.);
  if(rr>1.25&&rr<2.6){float t=rr*.55;float b1=tz(vec2(t*.9,.31)).x,b2=tz(vec2(t*3.7,.73)).y,b3=tz(vec2(t*13.,.13)).x;
   float dt=1.-smoothstep(.004,.03,fw);float bands=clamp(.10+1.15*(b1*.55+b2*.55-.16+(b3-.5)*.75*dt),0.,1.);
   bands*=smoothstep(1.34,1.42,rr)*(1.-smoothstep(2.36,2.44,rr));bands*=1.-.88*smoothstep(.028,.012,abs(rr-2.03));bands*=1.-.5*smoothstep(.02,.008,abs(rr-1.68));
   ring=bands;rc=mix(vec3(.50,.31,.78),vec3(1.05,.78,1.10),b2*.7+b1*.4)*(.62+.38*smoothstep(-1.6,1.2,u));
   if(v<0.){ring*=1.-disc;ring*=smoothstep(.0,.5,length(q-sl.xy*-1.4)-.55)*.7+.3;}else ring*=mix(1.,.62,disc);}
  ring*=.80;c+=pl*ex;c=mix(c,rc*1.02,ring*ex*.9);stars*=1.-ring*.8;}
 float fm=dot(d,${v3(MOON)});
 if(fm>.9){vec2 q=vec2(dot(d,${v3(me1)}),dot(d,${v3(me2)}))/fm/.053;float r=length(q);if(r<1.6){float a=1.-smoothstep(1.-fwidth(r)*1.5,1.,r);
  vec3 n=vec3(q,sqrt(max(1.-r*r,0.)));float l=dot(n,normalize(vec3(.88,.10,-.30)));float cr=tz(q*.21+.6).z*.5+tz(q*.55).x*.5;
  vec3 mc=vec3(1.05,.78,1.05)*smoothstep(-.06,.42,l)*(.45+.9*cr)+vec3(.30,.20,.55)*pow(1.-n.z,3.)*.35;
  c=mix(c,c*.86+mc,a);c+=vec3(.6,.4,.85)*exp(-max(r-1.,0.)*7.)*(1.-a)*smoothstep(-.2,1.,q.x)*.22;stars*=1.-a;}}
 c+=stars;
 if(uMt.x>0.){vec3 h=normalize(mix(uMa,uMb,uMt.x)),t=normalize(mix(uMa,uMb,max(uMt.x-.22,0.)));vec3 ab=h-t;float k=clamp(dot(d-t,ab)/dot(ab,ab),0.,1.);float q=length(d-t-ab*k);
  c+=vec3(1.4,1.2,1.8)*k*k*smoothstep(.0022,.0002,q)*uMt.y;}
 float dr=uTime*.00005;vec2 cu=vec2(fract(az/6.28318+.5+dr),(degrees(el)-(${EL0}.))/${EL1-EL0}.);
 if(cu.y<1.){vec4 cl=texture2D(tCl,vec2(cu.x,max(cu.y,0.)));c=c*(1.-cl.a*.97)+cl.rgb;}
 c=mix(c,hz*.68,1.-smoothstep(-.02,.002,d.y));c+=hz*.35*exp(-abs(d.y)*28.);
 return c;}`;

/* ---------- renderer ---------- */
await progress('Starting the renderer',.05);
const canvas=$('view');
const gl=new THREE.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance'});
gl.outputColorSpace=THREE.LinearSRGBColorSpace;gl.toneMapping=THREE.NoToneMapping;gl.autoClear=true;gl.info.autoReset=false;
const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(50,1,.25,30000);cam.rotation.order='YXZ';

await buildLand();
await progress('Planting trees',.58);

const dtex=(d,w,h,f,t,o={})=>Object.assign(new THREE.DataTexture(d,w,h,f,t),{magFilter:THREE.LinearFilter,minFilter:THREE.LinearFilter,needsUpdate:true,...o});
U.tH.value=dtex(H,N,N,THREE.RedFormat,THREE.FloatType,{magFilter:THREE.NearestFilter,minFilter:THREE.NearestFilter});
U.tNr.value=dtex(nrm,N,N,THREE.RGBAFormat,THREE.HalfFloatType);
U.tC.value=dtex(cover,N,N,THREE.RGBAFormat,THREE.UnsignedByteType);U.tC2.value=dtex(cover2,N,N,THREE.RGBAFormat,THREE.UnsignedByteType);
{ // tileable detail noise, four channels
 const n=256,d=new Uint8Array(n*n*4);
 for(let c=0;c<4;c++){const f=new Float32Array(n*n);let lo=9,hi=-9;
  for(let o=0,p=[4,8,16,32][c],a=1;p<=128&&o<6;o++,p*=2,a*=.55){const g=new Float32Array(p*p).map(()=>R()),q=n/p;
   for(let y=0;y<n;y++)for(let x=0;x<n;x++){let i=x/q|0,j=y/q|0,u=x/q-i,v=y/q-j;u=u*u*(3-2*u);v=v*v*(3-2*v);const I=(i+1)%p,J=(j+1)%p;
    f[y*n+x]+=a*lerp(lerp(g[j*p+i],g[j*p+I],u),lerp(g[J*p+i],g[J*p+I],u),v)}}
  for(const v of f){lo=Math.min(lo,v);hi=Math.max(hi,v)}for(let i=0;i<n*n;i++)d[i*4+c]=(f[i]-lo)/(hi-lo)*255}
 U.tZ.value=dtex(d,n,n,THREE.RGBAFormat,THREE.UnsignedByteType,{wrapS:THREE.RepeatWrapping,wrapT:THREE.RepeatWrapping,minFilter:THREE.LinearMipmapLinearFilter,generateMipmaps:true,anisotropy:8});
}

/* ---------- bake sky panoramas ---------- */
{
 const qs=new THREE.Scene(),qc=new THREE.Camera(),q=new THREE.Mesh(new THREE.PlaneGeometry(2,2));q.frustumCulled=false;qs.add(q);
 const bake=async(w,h,f,tiles,txt,a,b)=>{const rt=new THREE.WebGLRenderTarget(w,h,{type:THREE.HalfFloatType,depthBuffer:false,generateMipmaps:false,wrapS:THREE.RepeatWrapping});
  q.material=new THREE.ShaderMaterial({vertexShader:QUAD,fragmentShader:f,depthTest:false,depthWrite:false});rt.scissorTest=true;gl.autoClear=false;
  for(let i=0;i<tiles;i++){rt.scissor.set(Math.floor(i*w/tiles),0,Math.ceil(w/tiles)+1,h);gl.setRenderTarget(rt);gl.render(qs,qc);gl.getContext().flush();await progress(txt,lerp(a,b,(i+1)/tiles))}
  gl.setRenderTarget(null);gl.autoClear=true;q.material.dispose();return rt.texture};
 { // close-up detail with mipmaps, then the field layout read back so props land in the right fields
  const once=(w,f,o)=>{const rt=new THREE.WebGLRenderTarget(w,w,{depthBuffer:false,...o});q.material=mat(QUAD,f,{depthTest:false,depthWrite:false});gl.setRenderTarget(rt);gl.render(qs,qc);q.material.dispose();return rt};
  U.tD.value=once(1024,DETAIL,{generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter,wrapS:THREE.RepeatWrapping,wrapT:THREE.RepeatWrapping,anisotropy:8}).texture;
  const rt=once(N,`#define WORLD ${W}.\n${COMMON}${FIELDS}`,{});gl.readRenderTargetPixels(rt,0,0,N,N,fields);gl.setRenderTarget(null);rt.dispose()}
 populate();
 U.tMw.value=await bake(2048,768,MILKY,8,'Scattering stars',.6,.68);
 U.tCl.value=await bake(touch?3072:4096,touch?384:512,CLOUDS,32,'Stacking the clouds',.68,.93);
}

/* ---------- sky and stars ---------- */
const meteor={uMt:{value:new THREE.Vector4()},uMa:{value:new V3()},uMb:{value:new V3()}};
const sky=new THREE.Mesh(new THREE.BoxGeometry(2,2,2),mat('varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*50.,1.);gl_Position=p;}',SKY+'varying vec3 vD;void main(){gl_FragColor=vec4(skyCol(normalize(vD)),1.);}',{side:THREE.BackSide,depthTest:false,depthWrite:false,uniforms:meteor}));
sky.frustumCulled=false;sky.renderOrder=-10;scene.add(sky);
{
 const n=touch?5000:9000,p=new Float32Array(n*3),c=new Float32Array(n*4),r=rng(12),bn=new V3().crossVectors(sph(-6,9),sph(-34,42)).normalize(),d=new V3();
 for(let i=0;i<n;){d.set(r()*2-1,r(),r()*2-1);const l=d.length();if(l>1||l<.1)continue;d.divideScalar(l);const w=d.dot(bn);if(r()>.32+.68*Math.exp(-w*w*22))continue;
  d.toArray(p,i*3);const m=Math.pow(r(),9),t=r();c.set([t<.6?.85:1,t<.6?.88:.82,1,.22+m*2.4],i*4);i++}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(p,3));g.setAttribute('aC',new THREE.BufferAttribute(c,4));
 const m=mat(`uniform float uTime,uPx;uniform sampler2D tCl;attribute vec4 aC;varying vec3 vC;void main(){vec3 d=position;gl_Position=projectionMatrix*mat4(mat3(viewMatrix))*vec4(d*50.,1.);
  float el=degrees(asin(d.y)),az=atan(d.x,-d.z);float a=smoothstep(1.,16.,el);if(el<${EL1}.)a*=1.-texture2D(tCl,vec2(fract(az/6.28318+.5+uTime*.00005),(el-(${EL0}.))/${EL1-EL0}.)).a;
  float f=dot(d,${v3(PLANET)});if(f>.1&&length(d/f-${v3(PLANET)})<.337)a*=.05;
  a*=.8+.2*sin(uTime*(1.+fract(d.x*91.)*2.)+d.z*400.);vC=aC.rgb*a*(.45+aC.w);gl_PointSize=clamp(uPx/900.,.7,2.5)*(1.7+aC.w*1.9);}`,
  'varying vec3 vC;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vC*pow(max(1.-r,0.),1.6)*1.7,1.);}',{blending:THREE.AdditiveBlending,depthTest:false,depthWrite:false});
 const s=new THREE.Points(g,m);s.frustumCulled=false;s.renderOrder=-9;scene.add(s);s.onBeforeRender=()=>{};
}

/* ---------- terrain: 20 x 20 tiles with four detail levels, plus far hills ---------- */
const PATCH=touch?30:42;
const T_FRAG=`${COMMON}varying vec3 vW;
#ifdef OUTER
varying vec3 vN;varying vec4 vC;
#endif
void main(){float dist=length(vW-uCam);
#ifdef OUTER
 vec3 n=normalize(vN);vec4 cv=vC,c2=vec4(.5,0.,1.,1.);float side=99.;
#else
 #ifndef FINE
 if(max(abs(vW.x-uPatch.x),abs(vW.z-uPatch.y))<${(PATCH-1.2).toFixed(1)})discard;
 #endif
 vec2 uv=luv(vW.xz);vec4 nn=texture2D(tNr,uv),cv=texture2D(tC,uv),c2=texture2D(tC2,uv);vec3 n=normalize(nn.xyz);float side=nn.w;
#endif
 Soil o=soil(vW.xz,cv,c2,side);float gs,ny=n.y;vec3 a=ground(vW.xz,o,cv,c2,ny,dist,gs);float ao=clamp(1.12-max((c2.r-.5)*1.5,0.),.45,1.);
#ifndef OUTER
 float k=smoothstep(95.,30.,dist);
 if(k>0.){float e=clamp(dist*.004,.025,.2);vec2 p=vW.xz;Soil x=o,z=o;x.s+=o.dir.x*e;z.s+=o.dir.y*e;
  vec4 nx=texture2D(tNr,luv(p+vec2(e,0.))),nz=texture2D(tNr,luv(p+vec2(0.,e)));if(o.rd<20.){x.rd=nx.w;z.rd=nz.w;}
  float h=relief(p,o);vec2 g=vec2(relief(p+vec2(e,0.),x)-h,relief(p+vec2(0.,e),z)-h)/e;n=normalize(n-vec3(g.x,0.,g.y)*k*.85);ao*=mix(1.,clamp(.70+h*4.2,.62,1.),k*.8);}
#endif
 float vis=cv.b*(dist<220.?treeShadow(vW):1.);float near=smoothstep(26.,4.,dist)*gs;
 vec3 c=shade(a,n,vW,vis,(1.-.3*near)*ao*(1.-.35*cv.r));
 float wet=smoothstep(1.4,-.2,o.shore);if(wet>0.){vec3 r=reflect(normalize(vW-uCam),n);c+=horizon(r)*wet*.35*pow(1.-max(r.y,0.),3.);}
 gl_FragColor=vec4(fog(c,vW),1.);}`;
const landMat=mat('varying vec3 vW;void main(){vW=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',T_FRAG);
// A finely divided sheet follows the viewer, so furrows, ruts and banks near the feet are real shapes, not paint.
const fine=(()=>{const n=touch?150:280,g=new THREE.PlaneGeometry(PATCH*2,PATCH*2,n,n);g.rotateX(-Math.PI/2);
 const m=new THREE.Mesh(g,mat(`${COMMON}varying vec3 vW;void main(){vec2 p=position.xz+uPatch;vec2 u=luv(p);vec4 nn=texture2D(tNr,u);Soil o=soil(p,texture2D(tC,u),texture2D(tC2,u),nn.w);
  float e=max(abs(position.x),abs(position.z)),f=smoothstep(${PATCH}.,${(PATCH*.72).toFixed(1)},e);vW=vec3(p.x,land(p)+relief(p,o)*f,p.y);gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}`,T_FRAG,{defines:{FINE:1}}));m.frustumCulled=false;m.userData.step=PATCH*2/n;scene.add(m);return m})();
function movePatch(){const on=cam.position.y-hAt(cam.position.x,cam.position.z)<45,q=fine.userData.step*4;fine.visible=on;on?U.uPatch.value.set(Math.round(cam.position.x/q)*q,Math.round(cam.position.z/q)*q):U.uPatch.value.set(1e9,1e9)}
const tiles=[],LV=[64,32,16,8],idx=LV.map(n=>{const a=[],w=n+3;for(let j=0;j<n+2;j++)for(let i=0;i<n+2;i++){const k=j*w+i;a.push(k,k+w,k+1,k+1,k+w,k+w+1)}return new THREE.BufferAttribute(new Uint16Array(a),1)});
function tileGeo(ti,tj,l){const n=LV[l],st=64/n,w=n+3,p=new Float32Array(w*w*3);let o=0; // outermost ring of vertices forms a skirt
 for(let j=-1;j<=n+1;j++)for(let i=-1;i<=n+1;i++){const a=clamp(i,0,n),b=clamp(j,0,n),gi=ti*64+a*st,gj=tj*64+b*st;p[o++]=gi*S-HALF;p[o++]=H[gj*N+gi]-(a!==i||b!==j?14:0);p[o++]=gj*S-HALF}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(p,3));g.setIndex(idx[l]);g.computeBoundingSphere();return g}
for(let j=0;j<20;j++)for(let i=0;i<20;i++){const m=new THREE.Mesh(undefined,landMat);m.matrixAutoUpdate=false;scene.add(m);tiles.push({m,g:[],i,j,x:(i+.5)*300-HALF,z:(j+.5)*300-HALF,l:-1})}
function lodTiles(){for(const t of tiles){const d=Math.max(Math.abs(cam.position.x-t.x),Math.abs(cam.position.z-t.z)),h=Math.max(cam.position.y-150,0),q=d+h*.6,l=q<480?0:q<950?1:q<1700?2:3;
 if(l!==t.l){t.l=l;t.m.geometry=t.g[l]??=tileGeo(t.i,t.j,l)}}}
{
 const n=224,st=125,p=[],nr=[],cv=[],ix=[];
 for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){const x=(i-n/2)*st,z=(j-n/2)*st,h=hfn(x,z),e=40;p.push(x,h,z);const a=hfn(x-e,z)-hfn(x+e,z),b=hfn(x,z-e)-hfn(x,z+e),l=Math.hypot(a,2*e,b);nr.push(a/l,2*e/l,b/l);
  cv.push(woodFn(x,z,h),.5,.15+.6*sstep(-.1,.3,n2(x/900+50,z/900)-x/9000),0);
  if(i<n&&j<n&&(Math.max(Math.abs(x+st/2),Math.abs(z+st/2))>HALF)){const k=j*(n+1)+i;ix.push(k,k+n+1,k+1,k+1,k+n+1,k+n+2)}}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nr,3));g.setAttribute('aCov',new THREE.Float32BufferAttribute(cv,4));g.setIndex(ix);
 const m=new THREE.Mesh(g,mat('attribute vec4 aCov;varying vec3 vW,vN;varying vec4 vC;void main(){vW=position;vN=normal;vC=aCov;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',T_FRAG,{defines:{OUTER:1}}));m.frustumCulled=false;scene.add(m);
}

/* ---------- grass: tufts that wrap around the walker ---------- */
function grassLayer(count,span,size){
 const r=rng(count),g=new THREE.InstancedBufferGeometry(),p=[],ix=[];
 for(let b=0;b<5;b++){const a=b*1.257+r(),c=Math.cos(a),s=Math.sin(a),o=.10+r()*.16,h=.6+r()*.5,lean=.16+r()*.3,k=p.length/4;
  for(const[t,w]of[[0,1],[.5,.75],[1,0]])for(const sd of t<1?[-1,1]:[0]){const q=o+lean*t*t;p.push(c*q-s*sd*w*.017,t*h,s*q+c*sd*w*.017,a)}
  ix.push(k,k+1,k+2,k+2,k+1,k+3,k+2,k+3,k+4)}
 g.setAttribute('position',new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Float32Array(p),4),3,0));g.setIndex(ix);
 const d=new Float32Array(count*4);for(let i=0;i<d.length;i++)d[i]=r();g.setAttribute('aR',new THREE.InstancedBufferAttribute(d,4));g.instanceCount=count;
 const m=new THREE.Mesh(g,mat(`${COMMON}attribute vec4 aR;varying vec3 vW,vA,vB;varying float vT,vV;
 void main(){float SP=${span.toFixed(1)};vec2 c=aR.xy*SP;c=uCam.xz+mod(c-uCam.xz+SP*.5,SP)-SP*.5;float y=land(c),d=distance(vec3(c.x,y,c.y),uCam);vec2 uv=luv(c);vec4 cv=texture2D(tC,uv),c2=texture2D(tC2,uv),nn=texture2D(tNr,uv);Soil o=soil(c,cv,c2,nn.w);
  float gs;vec3 a=ground(c,o,cv,c2,normalize(nn.xyz).y,d,gs);y+=relief(c,o)*.6;float z=tz(c*.021).y,s=${size.toFixed(2)}*(.35+.75*aR.z+.7*z)*(1.-smoothstep(SP*.34,SP*.5,d));s*=step(aR.w,gs*1.05);
  float tall=o.kind<.5?1.:o.kind<1.5?.36:o.kind<2.5?.45:.42;float reed=smoothstep(3.4,1.2,o.shore)*smoothstep(-.6,.4,o.shore);tall=mix(tall,.35+.75*tz(c*.045).x,o.wild);tall=mix(tall,2.1,reed*step(.45,tz(c*.05).z));s*=mix(tall,.5,o.wood);
  s*=smoothstep(.35,2.4,d);float fl=step(.955,fract(aR.w*37.))*step(.25,o.wild)*(1.-o.wood)*step(.42,tz(c*.037).w);vB=fl*(fract(aR.z*91.)<.55?vec3(.42,.085,.045):vec3(.27,.17,.42));a=mix(a,vec3(.15,.19,.06),reed*.7);
  if(max(abs(c.x),abs(c.y))>${HALF-10}.)s=0.;
  float an=aR.z*6.28;mat2 R=mat2(cos(an),sin(an),-sin(an),cos(an));vec3 p=position;p.xz=R*p.xz;p.xz*=1.+d*.022;if(fl>.5)p.y*=.72;p*=s;
  float w=sin(uTime*1.7+c.x*.16+c.y*.11)+.6*sin(uTime*3.1+c.x*.5+aR.z*6.);float t=position.y;p.xz+=vec2(.8,.35)*(w*.055+.05)*t*t*s*2.;
  vW=vec3(c.x,y-.03,c.y)+p;vT=t;vA=a*(.8+.5*aR.w);vV=cv.b*treeShadow(vec3(c.x,y+.3,c.y));gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}`,
 `${COMMON}varying vec3 vW,vA,vB;varying float vT,vV;void main(){vec3 n=normalize(texture2D(tNr,luv(vW.xz)).xyz);float t=clamp(vT,0.,1.);vec3 vd=normalize(vW-uCam);
  vec3 al=vA;if(vB.r>.01)al=mix(vA*.7,vB,smoothstep(.62,.72,t));vec3 c=shade(al*mix(.62,1.35,t),n,vW,vV,.6+.4*t);c+=vA*t*t*vec3(.75,.42,.85)*pow(max(dot(vd,GLOW),0.),5.)*.9;c+=vA*t*vec3(1.1,.5,.18)*vV*.55;gl_FragColor=vec4(fog(c,vW),1.);}`,{side:THREE.DoubleSide}));
 m.frustumCulled=false;scene.add(m);return m}
const grass=[grassLayer(touch?10000:40000,34,.62),grassLayer(touch?14000:52000,130,.95)];

{const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d'),r=rng(3);
 for(let i=0;i<190;i++){const a=r()*6.283,q=Math.sqrt(r())*98,v=110+r()*145|0;x.save();x.translate(128+Math.cos(a)*q,128+Math.sin(a)*q);x.rotate(r()*6.28);x.fillStyle=`rgb(${v},${v},${v})`;x.beginPath();x.ellipse(0,0,14+r()*6,5+r()*3,0,0,7);x.fill();x.restore()}
 const t=new THREE.CanvasTexture(c);t.anisotropy=4;U.tLf.value=t}
/* ---------- things on the land ---------- */
const ctx={scene,mat,COMMON,SKY,meteor};
addWater(ctx);addBridges(ctx);addBales(ctx,bales);addRocks(ctx,rocks);
const vines=addVines(ctx,touch?6000:17000,touch?150:230),stones=addStones(ctx,touch?2500:6500,60);
/* ---------- trees ---------- */
const envelope=[ // unit-height crowns: broadleaf, cypress
 (u,a,r)=>{const y=Math.cos(u*Math.PI),q=Math.sin(u*Math.PI),b=.36*(1+.22*n2(a*1.3+r,u*5));return[Math.cos(a)*q*b,.63+y*.33,Math.sin(a)*q*b,Math.cos(a)*q,y+.15,Math.sin(a)*q]},
 (u,a)=>{const y=u,q=.105*Math.pow(Math.sin(Math.PI*Math.pow(1-u,.62)),.75)+.004;return[Math.cos(a)*q,.05+y*.95,Math.sin(a)*q,Math.cos(a),.25,Math.sin(a)]}];
const LOBES=[[0,.10,0,.66],[.21,-.03,.06,.56],[-.19,.0,.12,.60],[.03,-.06,-.22,.56],[-.06,-.09,.22,.50],[.15,.13,-.12,.46],[-.17,.10,-.13,.46]];
function crown(type,cards,size,seg,shrink,bare){
 const r=rng(9+type),p=[],n=[],uv=[],k=[],ix=[],env=envelope[type],put=(P,Nn,U1,V1,c)=>{p.push(...P);n.push(...Nn);uv.push(U1,V1);k.push(c)};
 const lobes=type||bare?[[0,0,0,1]]:LOBES.slice(0,cards||seg>5?7:4);
 for(const[lx,ly,lz,lr]of lobes){const b0=p.length/3,w=seg+1,h=type?seg+2:Math.max(seg-1,3);for(let j=0;j<=h;j++)for(let i=0;i<=seg;i++){const e=env(j/h,i%seg/seg*6.283,1),b=shrink*(1+(cards?0:.16*Math.sin(i%seg*2.4+j*1.9)))*lr;
  put([e[0]*b+lx,type?e[1]:.63+(e[1]-.63)*b+ly,e[2]*b+lz],[e[3]+lx*2,e[4]+ly*2,e[5]+lz*2],0,0,0);if(i<seg&&j<h){const q=b0+j*w+i;type?ix.push(q,q+w,q+1,q+1,q+w,q+w+1):ix.push(q,q+1,q+w,q+1,q+w+1,q+w)}}}
 if(!bare){const o=p.length/3,q=type?.012:.019;for(let j=0;j<2;j++)for(let i=0;i<=5;i++){const a=i%5*1.257;put([Math.cos(a)*q*(1.3-j*.5),j*.5-.03,Math.sin(a)*q*(1.3-j*.5)],[Math.cos(a),0,Math.sin(a)],0,0,-1);if(!j&&i<5)ix.push(o+i,o+i+6,o+i+1,o+i+1,o+i+6,o+i+7)}}
 const A=new V3(),B=new V3(),Q=new V3();
 for(let i=0;i<cards;i++){const u=type?r()*.97:Math.acos(1-2*r())/Math.PI,a=r()*6.283,e=env(u,a,1),[lx,ly,lz,lr]=lobes[i%lobes.length],q=type?.92:.78+r()*.26,s=size*(.7+r()*.6)*(type?1-u*.55:1);
  Q.set(e[3]+(r()-.5)*1.1,e[4]+(r()-.5)*1.1,e[5]+(r()-.5)*1.1).normalize();A.set(r()-.5,type?2:r()-.5,r()-.5).cross(Q).normalize().multiplyScalar(s);B.crossVectors(Q,A).normalize().multiplyScalar(s*(type?1.7:1));
  const c=[e[0]*q*lr+lx,type?e[1]:.63+(e[1]-.63)*q*lr+ly,e[2]*q*lr+lz],o=p.length/3;for(const[x,y]of[[-1,-1],[1,-1],[1,1],[-1,1]])put([c[0]+A.x*x+B.x*y,c[1]+A.y*x+B.y*y,c[2]+A.z*x+B.z*y],[e[3]+lx*2,e[4]+ly*2,e[5]+lz*2],x*.5+.5,y*.5+.5,1);ix.push(o,o+1,o+2,o,o+2,o+3)}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setAttribute('aK',new THREE.Float32BufferAttribute(k,1));g.setIndex(ix);return g}
const treeMat=mat(`${COMMON}attribute float aK;varying vec3 vW,vN,vL;varying vec2 vU;varying float vK,vV,vR;varying vec3 vO;
 void main(){vec4 w=instanceMatrix*vec4(position,1.);vec3 o=instanceMatrix[3].xyz;float s=length(instanceMatrix[1].xyz);w.xz+=vec2(.8,.4)*sin(uTime*1.3+o.x*.2+position.y*3.)*position.y*position.y*s*.006;
 if(aK>.5)w.xyz+=.03*sin(uTime*3.+position.zxy*40.+o.x);vW=w.xyz;vL=position*s;vN=normalize(mat3(instanceMatrix)*normal);vU=uv;vK=aK;vO=vec3(position.y,h21(o.xz),s);
 vV=texture2D(tC,luv(o.xz)).b;gl_Position=projectionMatrix*viewMatrix*w;}`,
 `${COMMON}uniform sampler2D tLf;varying vec3 vW,vN,vL;varying vec2 vU;varying float vK,vV,vR;varying vec3 vO;
 void main(){vec3 a=mix(vec3(.034,.052,.030),vec3(.066,.074,.032),vO.y);vec3 n=normalize(vN);float l=1.,dist=length(vW-uCam);
 if(vK>.5){vec4 t=texture2D(tLf,vU);float m=max(length(dFdx(vU)),length(dFdy(vU)))*256.;if(t.a*(1.+log2(max(m,1.))*.3)<.45)discard;l=.35+t.r*1.1;}
 else if(vK<-.5){a=vec3(.10,.075,.06);l=.6+.6*tz(vL.xy*vec2(3.,.4)).z;}
 else{vec4 z=tz(vL.xy*.19+vL.z*.11),q=tz(vL.zy*.31);n=normalize(n+(vec3(z.x,q.x,q.y)-.5)*1.5);l=.35+1.1*z.w*q.z*1.7;}
 float ao=.35+.65*smoothstep(.05,.95,vO.x);vec3 vd=normalize(vW-uCam);
 vec3 c=shade(a*l,n,vW,vV,ao);float rim=pow(1.-abs(dot(n,vd)),3.);c+=a*l*vec3(1.5,.8,2.)*rim*max(dot(vd,GLOW),0.)*1.6*ao;
 gl_FragColor=vec4(fog(c,vW),1.);}`,{side:THREE.DoubleSide});
const LOD=[[100,700],[420,5000],[1300,trees.length],[1e9,trees.length]];
const tMesh=[0,1].map(t=>LOD.map(([,cap],l)=>{const g=l===0?crown(t,t?330:460,t?.042:.078,10,t?.86:.80):l===1?crown(t,0,0,9,1.05):crown(t,0,0,l===2?5:3,1.14,l===3);
 const m=new THREE.InstancedMesh(g,treeMat,cap);m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);m.frustumCulled=false;if(l<2)m.layers.enable(1);scene.add(m);return m}));
const tGrid=new Map(),tKey=(x,z)=>(Math.floor(x/12)+512)*2048+Math.floor(z/12)+512;
for(const t of trees){const k=tKey(t.x,t.z);tGrid.has(k)?tGrid.get(k).push(t):tGrid.set(k,[t]);const c=Math.cos(t.a)*t.s*(t.t?1.1:1.3),s=Math.sin(t.a)*t.s*(t.t?1.1:1.3);t.m=new Float32Array([c,0,-s,0,0,t.s,0,0,s,0,c,0,t.x,t.y,t.z,1])}
for(const o of[...bales.map(b=>({...b,rad:1.05*b.s})),...rocks.filter(b=>b.s>.6).map(b=>({...b,rad:b.s*.95}))]){const k=tKey(o.x,o.z);tGrid.has(k)?tGrid.get(k).push(o):tGrid.set(k,[o])}
let tx=1e9,tz0=1e9,ty=9,vineNear=true;
function lodTrees(force){const x=cam.position.x,z=cam.position.z,y=cam.position.y;const w=cam.rotation.y;if(!force&&Math.hypot(x-tx,z-tz0)<6&&Math.abs(w-ty)<.2)return;tx=x;tz0=z;ty=w;vineNear=false;for(let i=-6;i<7&&!vineNear;i++)for(let j=-6;j<7;j++)if(fieldAt(x+i*19,z+j*19).kind===3){vineNear=true;break}
 const fx=-Math.sin(w),fz=-Math.cos(w),half=Math.atan(Math.tan(cam.fov*D2R/2)*cam.aspect),steep=Math.abs(cam.rotation.x)>.5,cut=steep?-1:Math.cos(Math.min(half+.32,3.1));
 const n=[[0,0,0,0],[0,0,0,0]];for(const t of trees){const d=Math.hypot(t.x-x,t.z-z,(t.y-y)*.7);let l=d<LOD[0][0]?0:d<LOD[1][0]?1:d<LOD[2][0]?2:3;if(l>1&&(t.x-x)*fx+(t.z-z)*fz<cut*Math.hypot(t.x-x,t.z-z))continue;while(l<2&&n[t.t][l]>=LOD[l][1])l++;tMesh[t.t][l].instanceMatrix.array.set(t.m,16*n[t.t][l]++)}
 tMesh.forEach((a,i)=>a.forEach((m,l)=>{m.count=n[i][l];m.instanceMatrix.clearUpdateRanges();m.instanceMatrix.addUpdateRange(0,m.count*16);m.instanceMatrix.needsUpdate=true}))}

/* ---------- houses and lamps ---------- */
{
 const p=[],n=[],k=[],ix=[],quad=(a,b,c,d,t)=>{const o=p.length/3,A=new V3(...a),q=new V3(...b).sub(A).cross(new V3(...d).sub(A)).normalize();for(const v of[a,b,c,d]){p.push(...v);n.push(q.x,q.y,q.z);k.push(t)}ix.push(o,o+1,o+2,o,o+2,o+3)};
 const b=(x0,x1,y0,y1,z0,z1,t)=>{quad([x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1],t);quad([x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0],t);quad([x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1],t);quad([x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0],t);quad([x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0],t)};
 // y above 1 is the roof zone; the shader turns it into real metres so pitches stay even
 b(-.5,.5,-.8,1,-.5,.5,0);
 quad([-.5,1,.5],[-.5,1.3,0],[-.5,1.3,0],[-.5,1,-.5],0);quad([.5,1,-.5],[.5,1.3,0],[.5,1.3,0],[.5,1,.5],0);
 quad([-.55,.97,.57],[.55,.97,.57],[.55,1.33,0],[-.55,1.33,0],1);quad([.55,.97,-.57],[-.55,.97,-.57],[-.55,1.33,0],[.55,1.33,0],1);
 quad([-.55,.97,.57],[-.55,1.33,0],[-.55,1.29,0],[-.55,.93,.57],1);
 b(.22,.30,1,1.44,-.24,-.13,2);
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));g.setAttribute('aP',new THREE.Float32BufferAttribute(k,1));g.setIndex(ix);
 const m=new THREE.InstancedMesh(g,mat(`${COMMON}attribute float aP;varying vec3 vW,vN,vL,vM;varying float vP,vV;varying vec3 vS;
 void main(){vS=vec3(length(instanceMatrix[0]),length(instanceMatrix[1]),length(instanceMatrix[2]));vL=position*vS;vM=normal;vP=aP;vW=(instanceMatrix*vec4(position,1.)).xyz;
  vN=normalize(mat3(instanceMatrix)*(normal/(vS*vS)));vV=texture2D(tC,luv(instanceMatrix[3].xz)).b;gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}`,
 `${COMMON}varying vec3 vW,vN,vL,vM;varying float vP,vV;varying vec3 vS;
 vec2 gF;float bx(vec2 p,vec2 h){vec2 d=abs(p)-h,f=gF;return (1.-smoothstep(-f.x,f.x,d.x))*(1.-smoothstep(-f.y,f.y,d.y));}
 void main(){vec3 n=normalize(vN),em=vec3(0.),a;if(!gl_FrontFacing)n=-n;float id=h21(floor(vS.xz*37.)+vS.y),u=abs(vM.x)>.5?vL.z:vL.x,len=abs(vM.x)>.5?vS.z:vS.x,dist=length(vW-uCam);gF=fwidth(vL.xz).x*vec2(0.)+vec2(length(fwidth(vL.xz)),fwidth(vL.y))+.004;
 if(vP<.5){vec4 z=tz(vec2(u,vL.y)*.11+id),q=tz(vec2(u,vL.y)*.6);a=mix(vec3(.42,.28,.19),vec3(.55,.42,.32),id)*(.6+.55*z.y+.25*q.z);
  a=mix(a,vec3(.27,.21,.18)*(.6+.9*tz(vec2(u*.8,vL.y*1.6)).z),smoothstep(.45,.62,z.x)*.8);
  float top=vS.y>14.?vS.y-1.4:vS.y-.5;vec2 cw=vec2(len/floor(max(len/3.1,1.)),2.8),c=vec2(u+len*.5,vL.y),i=floor(c/cw),f=(fract(c/cw)-.5)*cw;
  if(vL.y>0.&&vL.y<top){f.y+=.05;float side=abs(vM.x)>.5?step(0.,vM.x)+2.:step(0.,vM.z);float hs=h21(i*7.1+side*13.+id*91.);
   bool tower=vS.y>14.;float have=tower?step(.5,mod(i.y,2.)):step(.22,hs);bool door=i.y<.5&&hs>.80&&!tower;
   vec2 sz=door?vec2(.55,1.12):tower?vec2(.45,.85):vec2(.48,.68);vec2 o=door?f+vec2(0.,.33):f;
   float fr=bx(o,sz+.13)*have,w=bx(o,sz)*have;a=mix(a,vec3(.46,.38,.32),fr);
   float sh=(bx(o-vec2(sz.x+.38,0.),vec2(.26,sz.y))+bx(o+vec2(sz.x+.38,0.),vec2(.26,sz.y)))*have*(door||tower?0.:1.);a=mix(a,vec3(.10,.13,.10)*(.7+.5*step(.5,fract(o.y*8.))),sh);
   float lit=step(.42,fract(hs*7.3+id*3.));float mull=max(bx(vec2(o.x,0.),vec2(.03,1.)),bx(vec2(0.,o.y),vec2(1.,.03)))*(1.-smoothstep(30.,90.,dist));
   if(door){a=mix(a,vec3(.13,.07,.04)*(.7+.5*step(.12,fract(o.x*4.))),w);}else{a=mix(a,vec3(.03,.025,.06),w);em=vec3(2.7,.92,.20)*w*lit*(1.-mull*.85)*(.65+.5*smoothstep(-.7,.6,o.y));}}
  a*=.55+.45*smoothstep(-.3,1.4,vL.y);}
 else if(vP<1.5){float r=vL.x*3.4,s=vL.z*2.6;float k=smoothstep(130.,20.,dist);a=mix(vec3(.30,.115,.065),vec3(.42,.19,.10),tz(vec2(r,s)*.05+id).z);a*=mix(1.,(.55+.65*abs(sin(r*3.14)))*(.75+.35*fract(abs(s))),k);}
 else a=vec3(.33,.2,.15);
 float vis=vV*(dist<200.?treeShadow(vW+n*.25):1.);gl_FragColor=vec4(fog(shade(a,n,vW,vis,1.),vW)+em*(1.-haze(vW)*.75),1.);}`,{side:THREE.DoubleSide}),houses.length);
 const M=new THREE.Matrix4(),q=new THREE.Quaternion(),up=new V3(0,1,0);
 houses.forEach((h,i)=>{let y=1e9;for(const[a,b]of[[0,0],[1,0],[-1,0],[0,1],[0,-1]])y=Math.min(y,hAt(h.x+a*h.w*.45,h.z+b*h.w*.45));h.y=y+.35;m.setMatrixAt(i,M.compose(new V3(h.x,h.y,h.z),q.setFromAxisAngle(up,h.a),new V3(h.w,h.h,h.d)))});
 m.frustumCulled=false;m.layers.enable(1);scene.add(m);
 const lp=new THREE.CylinderGeometry(.05,.09,3.9,6);lp.translate(0,-1.95,0);const hd=new THREE.InstancedMesh(lp,mat(`${COMMON}varying vec3 vW,vN;void main(){vW=(instanceMatrix*vec4(position,1.)).xyz;vN=normal;gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}`,`${COMMON}varying vec3 vW,vN;void main(){gl_FragColor=vec4(fog(shade(vec3(.05,.045,.05),normalize(vN),vW,.3,1.),vW),1.);}`),lamps.length);
 lamps.forEach((l,i)=>hd.setMatrixAt(i,M.makeTranslation(l.x,l.y,l.z)));hd.frustumCulled=false;scene.add(hd);
}
/* glows: lamps, violet lights, fireflies */
const GLOW_F='varying vec3 vC;void main(){float r=length(gl_PointCoord-.5)*2.;float g=max(1.-r,0.);gl_FragColor=vec4(vC*(pow(g,2.4)*.55+smoothstep(.24,.08,r)*2.2),1.);}';
const add={blending:THREE.AdditiveBlending,transparent:true,depthWrite:false};
const glow=(pos,col,size,min)=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));
 const m=new THREE.Points(g,mat(`${COMMON}uniform float uPx;varying vec3 vC;void main(){vec4 v=viewMatrix*vec4(position,1.);float d=-v.z;gl_Position=projectionMatrix*v;gl_Position.z-=.0004*gl_Position.w*min(d*.02,1.);float s=${size.toFixed(2)}*uPx/max(d,.5),m=${min.toFixed(1)}*uPx/900.;gl_PointSize=clamp(s,m,uPx*.35);
 vC=${col}*(1.-haze(position)*.5)*(.86+.14*sin(uTime*2.3+position.x))*min(1.,.35+s/m*.65);}`,GLOW_F,add));m.frustumCulled=false;m.renderOrder=5;scene.add(m);return g.attributes.position};
glow(new Float32Array(lamps.flatMap(l=>[l.x,l.y,l.z])),'vec3(3.1,1.35,.40)',2.8,8);
const wPos=glow(new Float32Array(21),'vec3(1.5,.45,2.9)',5,15);
{const n=touch?90:220,d=new Float32Array(n*3).map(()=>R()),g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(d,3));
 const m=new THREE.Points(g,mat(`${COMMON}uniform float uPx;varying vec3 vC;void main(){float SP=90.;vec2 c=position.xy*SP+vec2(sin(uTime*.3+position.z*40.),cos(uTime*.23+position.x*50.))*2.5;c=uCam.xz+mod(c-uCam.xz+SP*.5,SP)-SP*.5;
 vec3 p=vec3(c.x,land(c)+.5+position.z*2.4+sin(uTime*.7+position.y*30.)*.4,c.y);vec4 v=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;float f=smoothstep(45.,25.,distance(p,uCam))*smoothstep(.6,2.,-v.z);
 gl_PointSize=clamp(.22*uPx/max(-v.z,.5),2.,40.);vC=vec3(1.7,1.0,.3)*f*pow(.5+.5*sin(uTime*(1.+position.z)+position.x*60.),3.);}`,GLOW_F,add));m.frustumCulled=false;m.renderOrder=6;scene.add(m)}

/* ---------- tree and house shadows near the walker ---------- */
const sRT=new THREE.WebGLRenderTarget(2048,2048,{depthTexture:new THREE.DepthTexture(2048,2048,THREE.UnsignedIntType)});
const sCam=new THREE.OrthographicCamera(-130,130,130,-130,1,900);sCam.layers.set(1);sCam.up.set(0,1,0);
const sMat=mat('attribute float aK;varying vec2 vU;varying float vK;void main(){vU=uv;vK=aK;gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);}','uniform sampler2D tLf;varying vec2 vU;varying float vK;void main(){if(vK>.5&&texture2D(tLf,vU).a<.45)discard;gl_FragColor=vec4(1.);}',{side:THREE.DoubleSide});
let sx=1e9,sz=1e9;
function shadows(){const x=Math.round(cam.position.x/8)*8,z=Math.round(cam.position.z/8)*8;if(x===sx&&z===sz)return;sx=x;sz=z;
 const c=new V3(x,hAt(x,z),z);sCam.position.copy(c).addScaledVector(KEY,450);sCam.lookAt(c);sCam.updateMatrixWorld();
 U.uSM.value.multiplyMatrices(sCam.projectionMatrix,sCam.matrixWorldInverse);U.tS.value=null;scene.overrideMaterial=sMat;gl.setRenderTarget(sRT);gl.clear();gl.render(scene,sCam);gl.setRenderTarget(null);scene.overrideMaterial=null;U.tS.value=sRT.depthTexture}

/* ---------- post: bloom, film curve, vignette ---------- */
const comp=new EffectComposer(gl,new THREE.WebGLRenderTarget(4,4,{type:THREE.HalfFloatType,samples:touch?0:4}));
comp.addPass(new RenderPass(scene,cam));const bloom=new UnrealBloomPass(new THREE.Vector2(4,4),.30,.7,.95);comp.addPass(bloom);
comp.addPass(new ShaderPass({uniforms:{tDiffuse:{value:null},t:{value:0}},vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
 fragmentShader:`uniform sampler2D tDiffuse;uniform float t;varying vec2 vUv;void main(){vec3 c=max(texture2D(tDiffuse,vUv).rgb,0.);c*=1.12;c=c*(1.+c*.12)/(1.+c*.62);c=mix(c,c*c*(3.-2.*min(c,1.)),.38);
 float l=dot(c,vec3(.25,.6,.15));c=max(mix(vec3(l),c,1.12),0.);vec2 q=vUv-.5;c*=1.-dot(q,q)*.55;c=mix(c*12.92,1.055*pow(c,vec3(.41667))-.055,step(.0031308,c));
 c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/200.;gl_FragColor=vec4(c,1.);}`}));
let scale=Math.min(devicePixelRatio||1,touch?1.25:1.5);const top=scale;
function size(){const w=innerWidth||800,h=innerHeight||500;gl.setPixelRatio(scale);gl.setSize(w,h,false);comp.setPixelRatio(scale);comp.setSize(w,h);cam.aspect=w/h;cam.updateProjectionMatrix();U.uPx.value=h*scale/2/Math.tan(cam.fov*D2R/2)}
addEventListener('resize',size);

/* ---------- movement ---------- */
const start=new V3(0,hAt(0,0)+1.75,0),pos=new V3(0,start.y+7,14),vel=new V3();
let yaw=0,pitch=.075,fly=false,playing=false,vy=0,grounded=true,found=0,fov=50;
if(innerWidth<innerHeight)yaw=-.3;
const keys=new Set(),stick={x:0,y:0};
const say=(t,s=4)=>{$('say').textContent=t;$('say').classList.add('on');clearTimeout(say.t);say.t=setTimeout(()=>$('say').classList.remove('on'),s*1000)};
const help=()=>{$('keys').textContent=touch?(fly?'Stick to fly, drag to look':'Stick to walk, drag to look'):fly?'W A S D fly · Space up · C down · Shift faster · mouse to look':'W A S D walk · Shift run · Space jump · F fly · mouse to look'};
function setFly(v){fly=v;$('fly').setAttribute('aria-pressed',v);$('fly').textContent=v?'Land':'Fly';if(v){vel.y=9;grounded=false}vy=0;help()}
function goHome(){pos.copy(start);vel.set(0,0,0);yaw=innerWidth<innerHeight?-.3:0;pitch=.075;setFly(false)}
$('fly').onclick=()=>{setFly(!fly);canvas.focus()};$('home').onclick=()=>{goHome();canvas.focus()};
$('snd').onclick=()=>{const on=$('snd').getAttribute('aria-pressed')!=='true';$('snd').setAttribute('aria-pressed',on);sound(on);canvas.focus()};
function lock(){if(touch)return;try{canvas.requestPointerLock()?.catch?.(()=>{})}catch{}}
$('go').onclick=()=>{playing=true;$('intro').classList.add('gone');$('hud').classList.add('on');$('top').classList.add('on');if(touch)$('stick').classList.add('on');help();canvas.focus();lock();sound(true);setTimeout(()=>{if(!touch)$('keys').style.opacity=.75},9000)};
addEventListener('keydown',e=>{if(!playing||e.ctrlKey||e.metaKey||e.altKey)return;if(e.target.tagName==='BUTTON'&&(e.code==='Space'||e.code==='Enter'))return;
 if(/^(Key[WASDC]|Arrow|Space|Shift)/.test(e.code)){keys.add(e.code);e.preventDefault()}if(e.repeat)return;if(e.code==='KeyF')setFly(!fly);if(e.code==='KeyR')goHome();if(e.code==='KeyM')$('snd').click()});
addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',()=>keys.clear());
const look=(dx,dy,k)=>{yaw-=dx*k;pitch=clamp(pitch-dy*k,-1.5,1.5)};
let drag=null;
canvas.addEventListener('pointerdown',e=>{if(!playing||document.pointerLockElement)return;canvas.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY,m:0};canvas.classList.add('drag')});
canvas.addEventListener('pointermove',e=>{if(document.pointerLockElement===canvas)look(clamp(e.movementX,-150,150),clamp(e.movementY,-150,150),.0022);else if(drag&&e.pointerId===drag.id){const x=e.clientX-drag.x,y=e.clientY-drag.y;drag.m+=Math.abs(x)+Math.abs(y);look(x,y,touch?.0055:.004);drag.x=e.clientX;drag.y=e.clientY}});
const end=e=>{if(drag&&e.pointerId===drag.id){if(drag.m<5&&e.type==='pointerup'&&e.pointerType==='mouse')lock();drag=null;canvas.classList.remove('drag')}};canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);
{const s=$('stick'),k=s.firstElementChild,mv=e=>{const b=s.getBoundingClientRect();let x=(e.clientX-b.left-60)/50,y=(e.clientY-b.top-60)/50,l=Math.hypot(x,y);if(l>1){x/=l;y/=l}stick.x=x;stick.y=y;k.style.transform=`translate(${x*38}px,${y*38}px)`};
 let id=null;s.addEventListener('pointerdown',e=>{id=e.pointerId;s.setPointerCapture(id);mv(e)});s.addEventListener('pointermove',e=>e.pointerId===id&&mv(e));const up=()=>{id=null;stick.x=stick.y=0;k.style.transform=''};s.addEventListener('pointerup',up);s.addEventListener('pointercancel',up)}

function move(dt){
 const k=c=>keys.has(c)?1:0;let f=k('KeyW')+k('ArrowUp')-k('KeyS')-k('ArrowDown')-stick.y,s=k('KeyD')+k('ArrowRight')-k('KeyA')-k('ArrowLeft')+stick.x;const l=Math.hypot(f,s);if(l>1){f/=l;s/=l}
 const run=k('ShiftLeft')||k('ShiftRight')||(touch&&l>.97),sp=fly?(run?150:48):(run?17:7),cy=Math.cos(yaw),sy=Math.sin(yaw),cp=fly?Math.cos(pitch):1;
 const wx=(-sy*f*cp+cy*s)*sp,wz=(-cy*f*cp-sy*s)*sp,e=1-Math.exp(-dt*(fly?3:9));vel.x+=(wx-vel.x)*e;vel.z+=(wz-vel.z)*e;
 pos.x+=vel.x*dt;pos.z+=vel.z*dt;
 const R0=Math.hypot(pos.x,pos.z);if(R0>2750){pos.x*=2750/R0;pos.z*=2750/R0;if(!move.edge){move.edge=1;say('The valley ends here. Turn back toward the lights.')}}else if(R0<2600)move.edge=0;
 for(const h of houses){const dx=pos.x-h.x,dz=pos.z-h.z;if(dx*dx+dz*dz>200||pos.y>h.y+h.h*1.35+1.5)continue;const c=Math.cos(h.a),q=Math.sin(h.a);let a=dx*c-dz*q,b=dx*q+dz*c;const A=h.w/2+.5,B=h.d/2+.5;
  if(Math.abs(a)<A&&Math.abs(b)<B){if(A-Math.abs(a)<B-Math.abs(b))a=Math.sign(a)*A;else b=Math.sign(b)*B;pos.x=h.x+a*c+b*q;pos.z=h.z-a*q+b*c}}
 for(let i=-1;i<2;i++)for(let j=-1;j<2;j++)for(const t of tGrid.get(tKey(pos.x+i*12,pos.z+j*12))||[]){const dx=pos.x-t.x,dz=pos.z-t.z,d=Math.hypot(dx,dz),q=t.rad||(t.sink?t.s*.3:t.t?.9:.5);if(d<q&&d>.001&&pos.y<t.y+t.s*(t.rad?1.3:1)+1.7){pos.x=t.x+dx/d*q;pos.z=t.z+dz/d*q}}
 const deck=deckAt(pos.x,pos.z),lv=waterAt(pos.x,pos.z),bed=hAt(pos.x,pos.z),swim=shoreAt(pos.x,pos.z)<0&&deck<-900?lv-.95:-999,g=Math.max(bed,deck>-900&&pos.y>deck-.2?deck:-999,swim)+1.75;
 const deep=shoreAt(pos.x,pos.z)<0&&deck<-900?clamp((lv-bed)/1.1):0;if(!fly&&deep>0){const q=1-Math.min(.55*deep,.55)*dt*9;vel.x*=q;vel.z*=q}
 if(fly){const wy=(Math.sin(pitch)*f+k('Space')-k('KeyC'))*sp;vel.y+=(wy-vel.y)*e;pos.y=clamp(pos.y+vel.y*dt,g,900)}
 else{if(grounded&&k('Space')){vy=6.5;grounded=false}if(!grounded){vy-=16*dt;pos.y+=vy*dt;if(pos.y<=g){pos.y=g;grounded=true;vy=0}}else pos.y+=(g-pos.y)*(1-Math.exp(-dt*18))}
}

/* ---------- violet lights and nearby lamps ---------- */
function lights(dt,t){
 let i=0,o=0;for(const w of wisps){
  if(w.got){const a=t*.7+w.k*.9;w.b.set(pos.x+Math.cos(a)*(3.4+w.k*.35),pos.y+.5+Math.sin(t*1.1+w.k)*.7,pos.z+Math.sin(a)*(3.4+w.k*.35));w.p.lerp(w.b,w.p.distanceTo(w.b)>80?1:1-Math.exp(-dt*2.2))}
  else{w.p.set(w.x+Math.sin(t*.4+i)*3,w.y+Math.sin(t*.9+i*2)*.6,w.z+Math.cos(t*.33+i)*3);
   if(playing&&w.p.distanceTo(pos)<5.5){w.got=true;w.k=found++;$('count').textContent=found;chime(found);say(found===7?'All seven lights are with you. Look up.':found===1?'A violet light drifts along with you':`${7-found} more ${found===6?'light':'lights'} to find`);shoot=found===7?40:1;mT=0}}
  w.p.toArray(wPos.array,i*3);i++}wPos.needsUpdate=true;
 lights.t=(lights.t||0)-dt;if(lights.t<=0){lights.t=.25;lights.near=[...lamps].map(l=>[Math.hypot(l.x-pos.x,l.z-pos.z),l]).sort((a,b)=>a[0]-b[0]).slice(0,8)}
 const near=[...lights.near.map(([d,l])=>[d,l,0]),...wisps.map(w=>[w.p.distanceTo(pos)-6,w.p,1])].sort((a,b)=>a[0]-b[0]);
 for(;o<8;o++){const[d,l,v]=near[o],f=sstep(150,70,d);U.uLP.value[o].set(l.x,l.y,l.z,0);v?U.uLC.value[o].set(1.7*f,.5*f,3.4*f):U.uLC.value[o].set(5.2*f,2.3*f,.7*f)}
}
let mT=9,mP=-1,shoot=1;
function meteors(dt){if(calm)return;if(mP<0){mT-=dt;if(mT<0){mP=0;const a=-50+Math.random()*90,e=22+Math.random()*24;meteor.uMa.value.copy(sph(a,e));meteor.uMb.value.copy(sph(a-14-Math.random()*14,e-9-Math.random()*8))}}
 else{mP+=dt*1.1;meteor.uMt.value.set(Math.min(mP,1)+1e-4,Math.sin(Math.PI*Math.min(mP,1)),0,0);if(mP>=1){mP=-1;meteor.uMt.value.x=0;mT=--shoot>0?.15+Math.random()*.5:(shoot=1,14+Math.random()*22)}}}

/* ---------- sound, synthesised ---------- */
let ac,master,brook;
function sound(on){if(!ac){if(!on)return;try{ac=new AudioContext()}catch{return}master=ac.createGain();master.gain.value=0;master.connect(ac.destination);
  const b=ac.createBuffer(1,ac.sampleRate*4,ac.sampleRate),d=b.getChannelData(0);let l=0;for(let i=0;i<d.length;i++){l=l*.97+(Math.random()*2-1)*.03;d[i]=l*6}for(let i=0;i<4000;i++)d[i]=d[i]*i/4000+d[d.length-4000+i]*(1-i/4000);
  const n=ac.createBufferSource();n.buffer=b;n.loop=true;n.loopEnd=(d.length-4000)/ac.sampleRate;const f=ac.createBiquadFilter();f.type='lowpass';f.frequency.value=480;const g=ac.createGain();g.gain.value=.20;n.connect(f).connect(g).connect(master);n.start();
  const o=ac.createOscillator(),og=ac.createGain();o.frequency.value=.07;og.gain.value=.09;o.connect(og).connect(g.gain);o.start();
  for(const[h,v]of[[98,.045],[146.8,.035],[220,.018],[277.2,.011],[329.6,.010]]){const a=ac.createOscillator(),c=ac.createGain(),q=ac.createOscillator(),r=ac.createGain();a.type='triangle';a.frequency.value=h;a.detune.value=Math.random()*8-4;c.gain.value=v;q.frequency.value=.03+Math.random()*.05;r.gain.value=v*.7;q.connect(r).connect(c.gain);a.connect(c).connect(master);a.start();q.start()}
  {const w=ac.createBufferSource(),q=ac.createBiquadFilter();w.buffer=b;w.loop=true;w.playbackRate.value=2.6;q.type='bandpass';q.frequency.value=900;q.Q.value=.5;brook=ac.createGain();brook.gain.value=0;w.connect(q).connect(brook).connect(master);w.start()}
  setInterval(()=>{if(ac.state!=='running'||document.hidden||pos.y-hAt(pos.x,pos.z)>30||Math.random()<.45)return;const t=ac.currentTime,a=ac.createOscillator(),c=ac.createGain();a.frequency.value=4100+Math.random()*500;c.gain.value=0;for(let i=0;i<5;i++){c.gain.setValueAtTime(0,t+i*.06);c.gain.linearRampToValueAtTime(.007,t+i*.06+.015);c.gain.linearRampToValueAtTime(0,t+i*.06+.045)}a.connect(c).connect(master);a.start(t);a.stop(t+.4)},900)}
 ac.resume?.();master.gain.setTargetAtTime(on?.8:0,ac.currentTime,.5)}
function chime(n){if(!ac)return;[0,4,7,11].forEach((s,i)=>{const t=ac.currentTime+i*.11,o=ac.createOscillator(),g=ac.createGain();o.frequency.value=440*Math.pow(2,(s+[0,2,4,5,7,9,12][n-1])/12);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.09,t+.02);g.gain.exponentialRampToValueAtTime(.0004,t+1.8);o.connect(g).connect(master);o.start(t);o.stop(t+2)})}

/* ---------- frame loop ---------- */
let last=0,acc=0,cnt=-60,tried=0,miss=0,ups=0,steady=false;
function frame(now){
 const raw=(now-last)/1000;last=now;const dt=Math.min(raw,.05);U.uTime.value+=calm?dt*.25:dt;const t=U.uTime.value;
 if(playing){move(dt);if(Math.abs(fov-60)>.05){fov+=(60-fov)*(1-Math.exp(-dt*1.6));cam.fov=fov;cam.updateProjectionMatrix();U.uPx.value=innerHeight*scale/2/Math.tan(fov*D2R/2)}}
 cam.position.copy(pos);cam.rotation.set(pitch,yaw+(playing||calm?0:Math.sin(t*.12)*.03),0);cam.updateMatrixWorld();U.uCam.value.copy(cam.position);
 const hi=pos.y-hAt(pos.x,pos.z);grass[0].visible=hi<25;grass[1].visible=hi<70;stones.visible=hi<25;vines.visible=hi<110&&vineNear;
 if(brook){const lake=waterAt(pos.x,pos.z)===LAKE.y,h=pos.y-hAt(pos.x,pos.z);brook.gain.setTargetAtTime(clamp(1-Math.max(shoreAt(pos.x,pos.z),0)/45)**2*(lake?.10:.55)*clamp(1-h/60),ac.currentTime,.4)}
 movePatch();lodTiles();lodTrees();lights(dt,t);meteors(dt);shadows();gl.info.reset();comp.render(dt);
 // drop or restore resolution to keep movement smooth
 if(raw<.25&&!document.hidden){acc+=raw;if(++cnt===45){const a=acc/45;acc=cnt=0;
  if(tried&&a>tried*.93){if(++miss>1){steady=true;scale=top;size()}} // not limited by pixels, so go back to full sharpness
  else if(tried)miss=0;tried=0;
  if(!steady){if(a>.024&&scale>.6){tried=a;scale=Math.max(.6,scale*.8);size()}else if(a<.0118&&scale<top&&ups<3){ups++;scale=Math.min(top,scale*1.12);size()}}}}
}
const boot=d=>{
 if(d?.p){pos.fromArray(d.p);yaw=d.y;pitch=d.i;for(const i of d.w||[]){wisps[i].got=true;wisps[i].k=found++}$('count').textContent=found;if(d.f)setFly(true)}

 size();lodTiles();lodTrees(true);
 requestAnimationFrame(n=>{last=n;frame(n);window.ready=true;$('load').hidden=true;$('go').hidden=false;gl.setAnimationLoop(frame);
  if(d?.p)$('go').textContent='Continue exploring'})};
window.claude?.hot?.snapshot?.(()=>playing?{p:pos.toArray(),y:yaw,i:pitch,f:fly,w:wisps.flatMap((w,i)=>w.got?[i]:[])}:{});
await progress('Lighting the villages',.96);
const Q=new URLSearchParams(location.search);if(Q.get('hud')==='0')document.body.classList.add('nohud');
if(Q.has('test')){window.render_game_to_text=()=>JSON.stringify({phase:playing?'playing':'ready',found,fly,moved:Math.hypot(pos.x,pos.z)>30,x:Math.round(pos.x),z:Math.round(pos.z),wading:shoreAt(pos.x,pos.z)<0});window.world={LAKE,river,bridges,bales,rocks,fieldAt,hAt,shoreAt,roads,pos,cam,gl,villages,houses,trees,wisps,keys,set:(x,y,z,a,b)=>{pos.set(x,y,z);yaw=a;pitch=b},U,frame,get scale(){return scale},set steady(v){steady=v;scale=top;size()}}}
window.claude?.hot?.ready?window.claude.hot.ready(boot):boot(window.claude?.hot?.data??{});
