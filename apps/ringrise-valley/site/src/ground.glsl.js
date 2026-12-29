// What the ground is made of at any point. Terrain, grass, vines and stones all read this, so they always agree.
export const GROUND=`
struct Soil{float kind,s,edge,rd,shore,wild,wood;vec2 dir;float id;}; // kind: 0 wheat, 1 stubble, 2 ploughed, 3 vineyard
vec4 tz(vec2 p){return texture2D(tZ,p);}
vec4 td(vec2 p){return texture2D(tD,p/3.);}  // fine detail: straw, clods, pebbles, cracks. One tile is 3 m
vec3 field(vec2 p){p/=175.;p+=(tz(p*.23).xy-.5)*.55;vec2 g=floor(p),f=p-g;float a=9.,b=9.;vec2 id=g;
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 o=vec2(i,j),c=o+h22(g+o)*.8+.1-f;float d=dot(c,c);if(d<a){b=a;a=d;id=g+o;}else if(d<b)b=d;}
 return vec3(h21(id+3.7),h21(id+91.3),sqrt(b)-sqrt(a));}
Soil soil(vec2 p,vec4 cv,vec4 c2,float side){Soil o;vec3 f=field(p);float r=length(p);if(r<150.)f=vec3(.2,.13,.2);
 o.id=f.x;o.kind=f.x<.36?0.:f.x<.60?1.:f.x<.80?2.:3.;float an=f.y*3.1416;o.dir=vec2(cos(an),sin(an));o.s=dot(p,o.dir)+tz(p*.0041).y*14.;o.edge=f.z;
 o.rd=cv.a>.06?side:99.;o.shore=c2.b*32.-4.;o.wood=smoothstep(.15,.6,cv.r+(tz(p*.031).x-.5)*.3);
 o.wild=max(max(smoothstep(.040,.022,f.z),smoothstep(11.,6.,o.shore)),max(smoothstep(.5,.75,c2.g),smoothstep(5.2,3.6,abs(o.rd))));return o;}
// Fine relief in metres, added to the land close to the viewer.
float relief(vec2 p,Soil o){vec4 d=td(p);float w=max(o.wild,o.wood),h;
 if(o.kind<.5)h=d.r*.022+d.g*.02;else if(o.kind<1.5)h=d.r*.022+.025*sin(o.s*12.6);
 else if(o.kind<2.5){float q=abs(fract(o.s/1.3)-.5)*2.;h=.19*q*q*(3.-2.*q)*(.75+.5*tz(p*.23).x)+d.g*.085;}
 else{float q=fract(o.s/2.6)-.5;h=.13*exp(-q*q*70.)+d.r*.022;}
 h=mix(h,d.r*.02+tz(p*.17).x*.20+o.wood*d.g*.045,w);h=mix(h,d.b*.055,smoothstep(2.6,.6,o.shore))*mix(.25,1.,smoothstep(-.6,.6,o.shore));
 float q=abs(o.rd),k=smoothstep(3.0,2.0,q);float road=.025*d.b+.01*d.g-.085*exp(-pow((q-.82)/.27,2.))+.03*exp(-q*q*7.);return mix(h,road,k);}
vec3 ground(vec2 p,Soil o,vec4 cv,vec4 c2,float ny,float dist,out float grass){
 vec4 z1=tz(p*.0041),z2=tz(p*.031),z3=tz(p*.23),d=td(p);float near=smoothstep(70.,6.,dist),mid=smoothstep(300.,60.,dist);d=mix(vec4(.5),d,near);
 vec3 a;grass=1.;
 if(o.kind<.5){a=vec3(.50,.285,.095);a*=1.+.10*sin(o.s*2.1)*mid;a*=.80+.4*d.r;}
 else if(o.kind<1.5){a=vec3(.62,.41,.185);float sw=smoothstep(-.25,.25,sin(o.s*1.05));a*=mix(.90,1.09,sw);a*=mix(1.,.80+.4*d.r+.16*sin(o.s*12.6)*near,mid);grass=.62;}
 else if(o.kind<2.5){a=vec3(.235,.130,.072)*(.82+.4*z2.z);a*=1.+.20*cos(o.s*4.833)*smoothstep(260.,50.,dist);a*=.70+.6*d.g;a=mix(a,vec3(.40,.25,.15),smoothstep(.62,.85,d.g)*near*.5);grass=.05;}
 else{a=vec3(.20,.185,.065);float q=abs(fract(o.s/2.6)-.5)*2.;a=mix(a,vec3(.33,.20,.115)*(.7+.6*d.g),smoothstep(.55,.25,q)*mid);
  a=mix(a,vec3(.070,.080,.030),smoothstep(.45,.2,q)*smoothstep(75.,130.,dist)*smoothstep(700.,250.,dist)*.85+.30*smoothstep(250.,700.,dist));grass=.42;}
 a*=.66+.68*mix(z1.x,z2.y,.5);a*=mix(1.,.74+.52*z3.z,mid);
 float cu=(c2.r-.5)*2.;a=mix(a,a*vec3(.60,.76,.52),clamp(cu*1.3,0.,1.));a=mix(a,vec3(.64,.45,.25)*(.8+.4*z2.x),clamp(-cu*1.1-.08,0.,.55)); // damp hollows, sun-bleached crests
 vec3 weeds=mix(vec3(.17,.155,.055),vec3(.42,.28,.11),z2.w);a=mix(a,weeds*(.7+.6*d.r),o.wild*.85);grass=mix(grass,1.,o.wild);
 a=mix(a,vec3(.115,.140,.045)*(.75+.5*z2.y),smoothstep(.40,.80,c2.g)*.75);
 float st=smoothstep(.955,.905,ny+(z2.x-.5)*.045)*(1.-o.wood);vec3 clay=mix(vec3(.50,.34,.235),vec3(.36,.24,.185),z2.z)*mix(.92,.62+.42*d.a,smoothstep(.35,.7,z3.y)*near)*(.72+.35*z3.x+.2*z2.w);a=mix(a,clay,st*.88);grass*=1.-st*.85;
 a=mix(a,mix(mix(vec3(.080,.060,.036),vec3(.15,.095,.045),z3.z)*(.55+.5*d.r+.4*d.g),vec3(.045,.05,.028),smoothstep(30.,160.,dist)),o.wood*.92);grass*=1.-o.wood*.72;
 float sh=o.shore+(z3.x-.5)*1.6;a=mix(a,vec3(.11,.145,.045)*(.7+.6*z3.y),smoothstep(12.,3.5,sh)*.7);
 vec3 bed=mix(vec3(.17,.125,.10),vec3(.44,.36,.31),d.b)*(.75+.5*z3.w);a=mix(a,bed*mix(.55,1.,smoothstep(-.2,1.1,sh)),smoothstep(2.2,1.0,sh));grass*=smoothstep(.2,1.1,sh);
 float q=abs(o.rd)+(z3.y-.5)*.7,road=smoothstep(2.7,1.9,q)*smoothstep(.5,2.,o.shore);
 vec3 gv=vec3(.56,.43,.335)*(.62+.45*d.b+.25*z3.w);gv*=1.-.30*exp(-pow((q-.82)/.3,2.));gv=mix(gv,weeds*.9,.55*exp(-q*q*9.)*smoothstep(.35,.7,z2.x));
 a=mix(a,gv,road*.95);grass*=1.-smoothstep(3.0,2.2,q)*step(abs(o.rd),20.);return a;}
`;
/* Tileable close-up detail, drawn once on the graphics card: R straw, G clods, B pebbles, A cracks. */
export const DETAIL=`varying vec2 vUv;
vec2 h2(vec2 p,float n){p=mod(p,n);vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)+n*.017);q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float pn(vec2 p,float n){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(h2(i,n).x,h2(i+vec2(1,0),n).x,f.x),mix(h2(i+vec2(0,1),n).x,h2(i+vec2(1,1),n).x,f.x),f.y);}
vec3 vo(vec2 p,float n){vec2 g=floor(p),f=p-g;float a=9.,b=9.;vec2 id;for(int j=-1;j<2;j++)for(int i=-1;i<2;i++){vec2 o=vec2(i,j),c=o+.1+.8*h2(g+o,n)-f;float d=dot(c,c);if(d<a){b=a;a=d;id=g+o;}else if(d<b)b=d;}return vec3(sqrt(a),sqrt(b),h2(id+7.,n).x);}
void main(){vec2 u=vUv;float straw=0.;
 for(int k=0;k<5;k++){float n=k<2?30.:46.;vec2 p=u*n+float(k)*3.7*vec2(1.,0.),g=floor(p);for(int j=-1;j<2;j++)for(int i=-1;i<2;i++){vec2 c=g+vec2(i,j),r=h2(c+float(k)*19.,n),q=p-c-r;float a=h2(c+float(k)*7.+3.,n).y*6.283;q=mat2(cos(a),-sin(a),sin(a),cos(a))*q;straw=max(straw,smoothstep(.055,.02,abs(q.y))*smoothstep(.75,.6,abs(q.x))*(.45+.55*r.x));}}
 straw=max(straw*.75,.35+.45*pn(u*64.,64.)*pn(u*12.,12.));
 vec2 w=(vec2(pn(u*8.,8.),pn(u*8.+3.,8.))-.5)*.10;vec3 c1=vo((u+w)*9.,9.),c2=vo((u+w)*21.,21.);float clod=max(sqrt(max(0.,1.-c1.x*1.5))*(.4+.6*c1.z),.75*sqrt(max(0.,1.-c2.x*1.5))*c2.z)*.8+.2*pn(u*64.,64.);
 float peb=0.;for(int k=0;k<3;k++){float n=k==0?16.:k==1?32.:56.;vec3 v=vo(u*n+float(k)*.37,n);peb=max(peb,smoothstep(.02,.35,v.y-v.x)*sqrt(max(0.,1.-v.x*v.x*1.7))*(.35+.65*v.z)*(1.-float(k)*.18)*step(k==0?.55:.2,v.z));}
 vec3 cr=vo((u+w*.6)*11.,11.),ck=vo((u+w)*19.,19.);float crack=smoothstep(.0,.045,cr.y-cr.x)*(.65+.35*smoothstep(0.,.12,ck.y-ck.x))*(.8+.2*pn(u*40.,40.));
 gl_FragColor=vec4(straw,clod,peb,crack);}`;
export const FIELDS=`varying vec2 vUv;void main(){vec2 p=vUv*WORLD-WORLD*.5;Soil o=soil(p,vec4(0.),vec4(.5,0.,1.,0.),99.);gl_FragColor=vec4(o.kind/3.,min(o.edge*4.,1.),fract(o.s/2.6),o.id);}`;
