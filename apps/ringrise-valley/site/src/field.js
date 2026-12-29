// Height field, noise and small maths helpers.
export const clamp=(x,a=0,b=1)=>x<a?a:x>b?b:x, lerp=(a,b,t)=>a+(b-a)*t;
export const sstep=(a,b,x)=>{x=clamp((x-a)/(b-a));return x*x*(3-2*x)};
export const rng=s=>()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
export const R=rng(77);
/* 2D gradient noise, about -0.7..0.7 */
const P=new Uint8Array(512),GX=new Float32Array(256),GY=new Float32Array(256);
{const p=[...Array(256).keys()];for(let i=255;i>0;i--){const j=R()*(i+1)|0;[p[i],p[j]]=[p[j],p[i]]}
 for(let i=0;i<512;i++)P[i]=p[i&255];for(let i=0;i<256;i++){GX[i]=Math.cos(i*.0245437);GY[i]=Math.sin(i*.0245437)}}
export function n2(x,y){const X=Math.floor(x),Y=Math.floor(y),fx=x-X,fy=y-Y,a=X&255,b=Y&255;
 const u=fx*fx*fx*(fx*(fx*6-15)+10),v=fy*fy*fy*(fy*(fy*6-15)+10);
 const h0=P[P[a]+b],h1=P[P[a+1]+b],h2=P[P[a]+b+1],h3=P[P[a+1]+b+1];
 const p=GX[h0]*fx+GY[h0]*fy,q=GX[h1]*(fx-1)+GY[h1]*fy,r=GX[h2]*fx+GY[h2]*(fy-1),s=GX[h3]*(fx-1)+GY[h3]*(fy-1);
 return p+(q-p)*u+(r-p)*v+(p-q-r+s)*u*v}

export const W=6000,N=1281,S=W/(N-1),HALF=W/2,H=new Float32Array(N*N); // a height every 4.7 m
export const hAt=(x,z)=>{const u=clamp((x+HALF)/S,0,N-1.001),v=clamp((z+HALF)/S,0,N-1.001),i=u|0,j=v|0,f=u-i,g=v-j,k=j*N+i;
 return (H[k]*(1-f)+H[k+1]*f)*(1-g)+(H[k+N]*(1-f)+H[k+N+1]*f)*g};
export function hfn(x,z){
 const wx=x+90*n2(x/700+5.3,z/700),wz=z+90*n2(x/700,z/700+9.1),r=Math.hypot(x,z);
 let h=n2(wx/1100+3.7,wz/1100+1.2)*85+n2(wx/430,wz/430)*46+n2(wx/170,wz/170)*10+n2(x/60,z/60)*1.1;
 h+=62*Math.exp(-(x*x+(z-10)*(z-10))/61000)-26*Math.exp(-(x*x+(z+760)*(z+760))/320000);
 if(r>2300)h+=sstep(2300,9500,r)*(130+Math.abs(n2(x/2500+7,z/2500))*640+(.5-Math.abs(n2(x/900+3,z/900+8)))*150);
 return h}

