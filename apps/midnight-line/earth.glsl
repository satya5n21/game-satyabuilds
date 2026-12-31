varying vec2 v;
uniform sampler2D flightPath,night,day,noiseMap,sky;
uniform float intro,finish,player,rush,calm;
uniform float aspect,time,bank,zoom,boost,low,home;
uniform mat3 basis;
uniform vec4 marks[24];
uniform vec3 flash;
const float PI=3.14159265;
mat2 rot(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
float grain(vec2 p){return texture2D(noiseMap,p/256.).r;}
float cloud(vec2 p){
 float a=0.,amp=.52;
 for(int i=0;i<6;i++){
  a+=amp*grain(p);p=mat2(1.66,1.18,-1.18,1.66)*p+17.;amp*=.52;
  if(i==3 && low>.5)break;
 }
 return a;
}
vec3 space(vec2 p,float d){
 vec3 c=texture2D(sky,p*.63+vec2(.51+time*.001,.38)).rgb;
 // A diagonal band of interstellar dust with a shadowed core.
 vec2 gal=rot(-.43)*p;
 float dust=cloud(gal*vec2(6.,14.)+13.);
 float band=abs(gal.y-.315+.23*(dust-.5));
 float neb=exp(-band*10.)*(.4+dust*dust*2.);
 float fine=grain(gal*850.);
 vec3 gas=mix(vec3(.08,.23,.52),vec3(.47,.19,.44),dust);
 c+=gas*neb*(.18+smoothstep(.44,.75,dust)*.6);
 c+=vec3(.62,.74,1.)*neb*pow(fine,11.)*.7+vec3(.004,.009,.034);
 c*=1.-.52*exp(-band*97.);
 vec2 m=p-vec2(aspect*.392,aspect<1.?.411:.303);
 float r=length(m),sz=min(.042,aspect*.046);
 c+=vec3(.16,.28,.45)*exp(-r*18.)*.55;
 if(r<sz){
  vec3 n=vec3(m/sz,sqrt(max(0.,1.-r*r/sz/sz)));
  float light=smoothstep(-.11,.48,dot(n,normalize(vec3(-.87,.28,.39))));
  c=mix(vec3(.06,.095,.17),vec3(1.,.986,.954)*(.48+.8*cloud(n.xy*5.)+.15*grain(n.xy*38.)),light);
 }
 // Sweep through luminous folds at different depths above the limb.
 float side=smoothstep(.08,.45,abs(p.x)/aspect);
 float az=p.x*1.7/max(.8,aspect);
 for(int j=0;j<3;j++){
   float k=float(j);
   float u=az+.16*p.y+.026*sin(time*.63+k+az*13.);
   float fold=sin(u*12.+time*.38+k*1.42)+.44*sin(u*28.+k*2.-time*.23);
   float y=p.y+.044+.16*p.x*p.x-.048-k*.026-side*(.097+.06*fold);
   float ray=grain(vec2(u*340.,time*.34+k*7.));
   float plume=exp(-abs(y)*(y<0.?175.:16.+9.*ray))*(.35+.7*ray);
   vec3 tint=mix(vec3(.03,.93,.59),vec3(.42,.17,1.),smoothstep(-.04,.11,y+.065*k+.06*az));
   c+=tint*plume*side*(.63-.12*k)*(1.+boost)*(1.-zoom);
 }
 return c;
}
void main(){
 vec2 p=rot(bank)*((v-.5)*vec2(aspect,1.));
 float z=max(zoom,intro),rad=min(.282,aspect*.418);
 float H=mix(.012+home*.044,-.075+.32*intro,z);
 float focus=mix(.94-rush*.13,1.55,z);
 float dist=mix(1.067,sqrt(1.+focus*focus/(rad*rad)),z*z);
 vec3 rd=normalize(vec3(p.x,p.y+H,-focus));
 // Aim at the tangent in flight, then at the centre.
 rd.yz=rot(-mix(acos(1./dist),PI*.5,z))*rd.yz;
 float b=-rd.y*dist;
 float disc=1.-dist*dist+b*b;
 float d=disc*focus/(2.*sqrt(dist*dist-1.));
 float edge=abs(d);
 float sun=exp(-abs(p.x+aspect*.318)*8.);
 vec3 blue=vec3(.055,.32,.88),color;
 if(disc<0.||b<0.){
   color=space(p,d)+blue*(.59*exp(-edge*48.)+.21*exp(-edge*9.));
 }else{
   vec3 n=rd*(b-sqrt(disc))+vec3(0.,dist,0.);
   vec3 g=basis*n;
   vec2 uv=vec2(.5+atan(g.x,g.z)/(2.*PI),.5+asin(clamp(g.y,-1.,1.))/PI);
   vec3 lights=texture2D(night,uv,-.65).rgb;
   if(rush>.16&&low<.5){
     vec2 blur=vec2(p.x,-p.y)*.003*rush;
     lights=mix(lights,.5*(texture2D(night,uv+blur).rgb+texture2D(night,uv-blur).rgb),rush*.32);
   }
   vec3 land=texture2D(day,uv).rgb;
   float city=max(0.,lights.r-lights.b*.66-.008);
   float dots=grain(uv*vec2(41400.,20700.));
   float glow=max(0.,texture2D(night,uv,2.).r-.091);
   vec2 q=uv*vec2(170.,85.)+vec2(time*.038,0.);
   q+=1.25*vec2(grain(q*.31),grain(q*.31+36.));
   // Sample the cloud bank at several heights along the viewing ray.
   vec2 wind=vec2(time*.024,.035*time);
   vec2 parallax=(p+vec2(0.,.48))*1.9;
   float channel=exp(-abs(p.x-player)*23.)*smoothstep(.12,.38,-p.y)*(1.-home)*(1.-z);
   q.x+=channel*sign(p.x-player)*.27;
   float density=cloud(q);
   float cap=low>.5?density:cloud(q+parallax*.44+wind);
   float veil=low>.5?cap:cloud(q+parallax+wind*1.6);
   float shadow=smoothstep(.53,.81,veil);
   density=max(density*.92,max(cap*.97,veil*.92))-.17*channel;
   float clouds=smoothstep(.47,.79,density);
   float relief=clamp(.62+3.5*(cap-veil)+.25*shadow,.24,1.);
   float glare=exp(-abs(p.x+.31*aspect)*4.);
   color=vec3(.007,.026,.071)+land*vec3(.12,.23,.36)+lights.b*vec3(.024,.084,.19);
   color+=vec3(.96,.48,.105)*glow*.68+vec3(1.,.68,.245)*city*(1.2+(7.+1.8*sin(time*2.+dots*43.))*pow(dots,2.1));
   color=mix(color,vec3(.32,.54,.87)*relief+glow*.65+vec3(.55,.28,.16)*glare,clouds*.63);
   float line=p.y+.255+.13*p.x*p.x+.019*sin(p.x*9.+time*.9);
   color+=vec3(1.,.49,.095)*(1.-z)*(1.-home)*(.06*(1.-smoothstep(-.015,.004,line))+.24*exp(-abs(line)*180.)*(.25+clouds));
   color+=vec3(.10,.24,.48)*glare*exp(-abs(p.y+.18)*6.);
   color+=vec3(.19,.14,.38)*clouds*flash.z;
   color+=vec3(1.,.46,.135)*flash.z*(.38+clouds)*exp(-length(p-flash.xy)*6.);
   float ocean=1.-smoothstep(.04,.21,land.g);
   float reflection=exp(-16.*abs(p.x-aspect*.392+.07*(grain(q*5.)-.5)));
   color+=ocean*(1.-z)*vec3(.21,.41,.67)*reflection*dots;
   color+=vec3(1.,.52,.09)*channel*.29;
   if(zoom>.01){
     color+=texture2D(flightPath,uv,-.5).rgb*zoom*1.07;
     for(int i=0;i<24;i++){
       float r=length(g-marks[i].xyz);
       if(marks[i].w<0.)color*=1.-z*.99*exp(-r*r*700.);
       else color+=z*vec3(1.,.63,.14)*(exp(-r*35.)+2.*exp(-r*175.));
     }
   }
   color+=blue*(.5*exp(-edge*55.)+.18*exp(-edge*9.));
 }
 color+=vec3(.39,.77,1.)*exp(-edge*250.)+vec3(.08,.36,.86)*exp(-edge*100.);
 color+=(1.-z)*sun*vec3(.96,.68,.42)*(1.65*exp(-edge*75.)+.44*exp(-edge*14.));
 // Amber lens streak and a warm sunrise just beyond the atmosphere.
 float dx=p.x+aspect*.318;
 float dy=p.y+H+.19*aspect*aspect*.101;
 color+=vec3(1.,.38,.075)*(1.-z)*(.67*exp(-length(vec2(dx,dy))*10.)+.66*exp(-abs(dy)*280.-abs(dx)*5.));
 vec2 sunrise=p-vec2(-rad*.61,.075+rad*.79);
 float corona=exp(-length(sunrise)*9.)+exp(-abs(sunrise.y)*190.-abs(sunrise.x)*6.);
 color+=vec3(1.,.49,.17)*corona*finish*(disc<0.?1.65:.7);
 color*=1.-.28*smoothstep(.28,.72,length(v-.5));
 gl_FragColor=vec4(color,1.);
}


