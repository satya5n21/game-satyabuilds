// Shapes the valley: erosion, a river and lake, then graded roads. No rendering here.
import {N,S,HALF,H,hAt,hfn,n2,rng,clamp,lerp,sstep} from './field.js';

export const LAKE={x:350,z:-930,r:185,y:0}, river=[];           // river points: {x,z,y,w}
export const waterDist=new Float32Array(N*N).fill(999);          // metres to the water's edge, negative inside
export const waterLevel=new Float32Array(N*N).fill(-999);
export const flow=new Float32Array(N*N);
const at=(x,z)=>clamp(Math.round((z+HALF)/S),0,N-1)*N+clamp(Math.round((x+HALF)/S),0,N-1);
export const shoreAt=(x,z)=>waterDist[at(x,z)], waterAt=(x,z)=>waterLevel[at(x,z)];
export const lakeRadius=a=>LAKE.r*(1+.20*Math.sin(a*2+.8)+.09*Math.sin(a*3+2.1)+.05*Math.sin(a*7+.4));

export async function shapeBase(tick){
 for(let j=0;j<N;j++){const z=j*S-HALF;for(let i=0;i<N;i++)H[j*N+i]=hfn(i*S-HALF,z);if(j%128===0)await tick(j/N)}
}

/* Droplet erosion: water runs downhill, cutting gullies and dropping silt in the hollows. */
export async function erode(count,tick){
 const r=rng(41),br=[];let bw=0;
 for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++){const w=Math.max(0,2.6-Math.hypot(x,y));if(w){br.push([y*N+x,w]);bw+=w}}for(const b of br)b[1]/=bw;
 for(let d=0;d<count;d++){
  let x=4+r()*(N-9),y=4+r()*(N-9),dx=0,dy=0,sp=1,wa=1,sed=0;
  for(let l=0;l<56;l++){const i=x|0,j=y|0,k=j*N+i,u=x-i,v=y-j,a=H[k],b=H[k+1],c=H[k+N],e=H[k+N+1];
   const gx=(b-a)*(1-v)+(e-c)*v,gy=(c-a)*(1-u)+(e-b)*u,h=(a*(1-u)+b*u)*(1-v)+(c*(1-u)+e*u)*v;
   dx=dx*.12-gx*.88;dy=dy*.12-gy*.88;const q=Math.hypot(dx,dy);if(q<1e-5)break;dx/=q;dy/=q;x+=dx;y+=dy;
   if(x<4||y<4||x>=N-5||y>=N-5)break;
   const I=x|0,J=y|0,K=J*N+I,U=x-I,V=y-J,dh=(H[K]*(1-U)+H[K+1]*U)*(1-V)+(H[K+N]*(1-U)+H[K+N+1]*U)*V-h;
   flow[k]+=wa;
   // fade at the map edge, where the distant hills must meet it, and on the first hilltop
   const ex=Math.max(Math.abs(i-N/2),Math.abs(j-N/2))*S,m=sstep(2960,2700,ex)*(.25+.75*sstep(60,170,Math.hypot(i-N/2,j-N/2)*S));
   const cap=Math.max(-dh,.012)*sp*wa*7;
   if(sed>cap||dh>0){const p=(dh>0?Math.min(dh,sed):(sed-cap)*.25)*m;sed-=p;H[k]+=p*(1-u)*(1-v);H[k+1]+=p*u*(1-v);H[k+N]+=p*(1-u)*v;H[k+N+1]+=p*u*v}
   else{const p=Math.min((cap-sed)*.32,-dh)*m;for(const[o,w]of br)H[k+o]-=p*w;sed+=p}
   sp=Math.sqrt(Math.max(sp*sp-dh*2.2,.05));if(sp>5)sp=5;wa*=.975}
  if(d%8000===0)await tick(d/count)}
 const t=new Float32Array(N*N);for(let n=0;n<5;n++){t.set(H);for(let j=1;j<N-1;j++)for(let i=1;i<N-1;i++){const k=j*N+i;H[k]=t[k]*.36+(t[k-1]+t[k+1]+t[k-N]+t[k+N])*.12+(t[k-N-1]+t[k-N+1]+t[k+N-1]+t[k+N+1])*.04}}
}

/* The river follows the lowest ground from the western hills down to the lake. */
export function carveWater(){
 const G=24,M=250,h=new Float32Array(M*M),cost=new Float32Array(M*M).fill(1e9),from=new Int32Array(M*M).fill(-1),done=new Uint8Array(M*M);
 for(let j=0;j<M;j++)for(let i=0;i<M;i++)h[j*M+i]=hAt(i*G-HALF,j*G-HALF);
 const id=(x,z)=>Math.round((z+HALF)/G)*M+Math.round((x+HALF)/G),A=id(-2450,-250),B=id(LAKE.x,LAKE.z);
 const heap=[[0,A]],push=e=>{heap.push(e);let i=heap.length-1;while(i&&heap[i][0]<heap[i-1>>1][0]){const p=i-1>>1;[heap[i],heap[p]]=[heap[p],heap[i]];i=p}};
 const pop=()=>{const t=heap[0],e=heap.pop();if(heap.length){heap[0]=e;let i=0;for(;;){let c=i*2+1;if(c>=heap.length)break;if(c+1<heap.length&&heap[c+1][0]<heap[c][0])c++;if(heap[c][0]>=heap[i][0])break;[heap[i],heap[c]]=[heap[c],heap[i]];i=c}}return t};
 cost[A]=0;while(heap.length){const[c,k]=pop();if(done[k])continue;done[k]=1;if(k===B)break;const x=k%M,y=k/M|0;
  for(let a=-1;a<2;a++)for(let b=-1;b<2;b++){if(!a&&!b)continue;const X=x+a,Y=y+b;if(X<6||Y<6||X>=M-6||Y>=M-6)continue;const q=Y*M+X,up=Math.max(0,h[q]-h[k]);
   const near=Math.hypot(X*G-HALF,Y*G-HALF)<330?400:0,e=c+Math.hypot(a,b)*(1+Math.max(0,h[q]+45)*.05)+up*1.6+near;if(e<cost[q]){cost[q]=e;from[q]=k;push([e,q])}}}
 let raw=[];for(let k=B;k>=0;k=from[k])raw.push([k%M*G-HALF,(k/M|0)*G-HALF]);raw.reverse();
 for(let n=0;n<7;n++)raw=raw.map((p,i)=>i&&i<raw.length-1?[(raw[i-1][0]+p[0]*2+raw[i+1][0])/4,(raw[i-1][1]+p[1]*2+raw[i+1][1])/4]:p);
 // resample every 4 m and add meanders
 let c=0;const line=[];for(let i=1;i<raw.length;i++){const[a,b]=raw[i-1],[x,z]=raw[i],l=Math.hypot(x-a,z-b);for(let d=0;d<l;d+=4){const t=d/l,s=(c+d),o=(15*Math.sin(s/62)+9*Math.sin(s/27+1.3))*sstep(0,200,s);line.push([lerp(a,x,t)-(z-b)/l*o,lerp(b,z,t)+(x-a)/l*o])}c+=l}
 for(let n=0;n<4;n++)for(let i=1;i<line.length-1;i++)for(const q of[0,1])line[i][q]=(line[i-1][q]+line[i][q]*2+line[i+1][q])/4;
 let sum=0,cnt=0;for(let a=0;a<6.28;a+=.2)for(const q of[0,.5,.95]){sum+=hAt(LAKE.x+Math.cos(a)*LAKE.r*q,LAKE.z+Math.sin(a)*LAKE.r*q);cnt++}LAKE.y=sum/cnt-5;
 let y=1e9;line.forEach(([x,z],i)=>{y=Math.min(y,hAt(x,z)-1.6);river.push({x,z,y,w:3.2+3.6*sstep(0,line.length*.6,i)+Math.sin(i*.09)*.7})});
 // no lower than the lake; smooth the drops into gentle runs
 for(const p of river)p.y=Math.max(p.y,LAKE.y);
 for(let n=0;n<60;n++)for(let i=1;i<river.length-1;i++)river[i].y=(river[i-1].y+river[i].y*2+river[i+1].y)/4;
 for(let i=1;i<river.length;i++)river[i].y=Math.min(river[i].y,river[i-1].y);
 const reach=95,R=Math.ceil(reach/S);
 for(const p of river){const ci=(p.x+HALF)/S,cj=(p.z+HALF)/S;for(let j=Math.max(0,Math.floor(cj)-R);j<=Math.min(N-1,cj+R);j++)for(let i=Math.max(0,Math.floor(ci)-R);i<=Math.min(N-1,ci+R);i++){const d=Math.hypot(i-ci,j-cj)*S-p.w,k=j*N+i;if(d<waterDist[k]){waterDist[k]=d;waterLevel[k]=p.y}}}
 for(let j=0;j<N;j++)for(let i=0;i<N;i++){const x=i*S-HALF-LAKE.x,z=j*S-HALF-LAKE.z,q=Math.hypot(x,z);if(q>LAKE.r*2.4)continue;const d=q-lakeRadius(Math.atan2(z,x)),k=j*N+i;if(d<waterDist[k]){waterDist[k]=d;waterLevel[k]=LAKE.y}}
 for(let k=0;k<N*N;k++){const d=waterDist[k];if(d>150)continue;const L=waterLevel[k],lake=L===LAKE.y;
  if(d<0)H[k]=L-Math.min(lake?5:1.35,.25-d*(lake?.075:.42));
  else{const x=k%N,z=k/N|0,bank=.18+.10*d+.0032*d*d+.6*Math.max(0,n2(x/9,z/9))*sstep(1,14,d),top=L+bank,keep=L+Math.min(.22+d*.07,1.3)*sstep(120,60,d)-sstep(60,120,d)*30;
   // soft minimum keeps the valley sides rounded; "keep" stops the water spilling out
   const a=H[k],f=clamp(.5+.5*(top-a)/9),m=lerp(top,a,f)-9*f*(1-f);H[k]=Math.max(lerp(m,a,sstep(90,150,d)),keep)}}
}

/* Roads get a smoothed long profile, so they cut into slopes and ride on low banks. */
export const bridges=[];
export function gradeRoads(roads){
 const wt=new Float32Array(N*N),tg=new Float32Array(N*N);
 for(const p of roads){let y=p.map(q=>hAt(q[0],q[1]));for(let n=0;n<70;n++)y=y.map((v,i)=>(y[Math.max(i-1,0)]+v*2+y[Math.min(i+1,y.length-1)])/4);
  let run=-1;for(let i=0;i<p.length;i++){const[x,z]=p[i],wet=shoreAt(x,z)<1.5;p[i][2]=y[i];
   if(wet&&run<0)run=i;if(run>=0&&(!wet||i===p.length-1)){const a=p[Math.max(run-2,0)],b=p[Math.min(i+2,p.length-1)];const L=Math.hypot(b[0]-a[0],b[1]-a[1]);
    if(L<60&&L>4&&!bridges.some(o=>Math.hypot(o.x-(a[0]+b[0])/2,o.z-(a[1]+b[1])/2)<25)){const mx=(a[0]+b[0])/2,mz=(a[1]+b[1])/2;bridges.push({x:mx,z:mz,l:L+9,a:Math.atan2(-(b[1]-a[1]),b[0]-a[0]),w:waterAt(mx,mz)})}run=-1}
   if(shoreAt(x,z)<5)continue;const ci=(x+HALF)/S,cj=(z+HALF)/S;for(let j=Math.floor(cj)-4;j<=cj+4;j++)for(let k=Math.floor(ci)-4;k<=ci+4;k++){if(k<0||j<0||k>=N||j>=N)continue;const w=sstep(17,5,Math.hypot(k-ci,j-cj)*S),q=j*N+k;if(w>wt[q]){wt[q]=w;tg[q]=y[i]}}}}
 for(let k=0;k<N*N;k++)if(wt[k]&&waterDist[k]>4)H[k]=lerp(H[k],tg[k],wt[k]*sstep(4,12,waterDist[k]));
 for(const b of bridges){const c=Math.cos(b.a),s=-Math.sin(b.a),e=q=>hAt(b.x+c*q*b.l*.5,b.z+s*q*b.l*.5);b.y0=e(-1)-.05;b.y1=e(1)-.05;b.rise=Math.max(.9,b.w+3-(b.y0+b.y1)/2)}
}
/* Height of a bridge deck under x,z, or -999 when not on one. */
export function deckAt(x,z,pad=0){for(const b of bridges){const dx=x-b.x,dz=z-b.z,c=Math.cos(b.a),s=-Math.sin(b.a),u=(dx*c+dz*s)/b.l+.5,v=-dx*s+dz*c;if(u>0&&u<1&&Math.abs(v)<2.3+pad)return lerp(b.y0,b.y1,u)+b.rise*Math.sin(u*Math.PI)**1.3}return -999}
