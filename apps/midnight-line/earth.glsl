varying vec2 v;
uniform sampler2D night,day,noiseMap,sky;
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
 float dust=cloud(p*vec2(4.,7.)+13.);
 float neb=exp(-abs(p.y-.34-.33*p.x+.22*(dust-.5))*10.);
 c+=vec3(.082,.09,.19)*neb*dust+vec3(.002,.005,.023);
 vec2 m=p-vec2(aspect*.392,aspect<1.?.411:.303);
 float r=length(m),sz=min(.042,aspect*.046);
 c+=vec3(.16,.28,.45)*exp(-r*18.)*.55;
 if(r<sz){
  vec3 n=vec3(m/sz,sqrt(max(0.,1.-r*r/sz/sz)));
  float light=smoothstep(-.04,.58,dot(n,normalize(vec3(-.87,.28,.39))));
  c=mix(vec3(.06,.095,.17),vec3(1.,.986,.954)*(.62+.65*cloud(n.xy*5.)),light);
 }
 float stripe=p.x*5.+sin(p.x*10.+time*.17)*1.3;
 float ribbon=.025+.038*(1.+sin(stripe+time*.23))+.024*grain(vec2(stripe*2.,time*.1));
 float y=-d-ribbon;
 float ray=.36+.64*grain(vec2(stripe*26.,time*.24));
 float aura=exp(-abs(y)*(y<0.?145.:21.))*ray;
 aura*=smoothstep(.12,.43,abs(p.x)/aspect)*(.55+.45*sin(6.*p.x+time*.36));
 c+=mix(vec3(.025,.97,.72),vec3(.52,.14,.94),smoothstep(.0,.11,y+p.x*.095))*aura*(1.+boost);
 return c;
}
void main(){
 vec2 p=rot(bank)*((v-.5)*vec2(aspect,1.));
 float z=zoom,rad=min(.307,aspect*.424);
 float H=mix(.012+home*.044,-.105,z);
 float focus=mix(.94,1.55,z);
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
   vec3 land=texture2D(day,uv).rgb;
   float city=max(0.,lights.r-lights.b*.66-.008);
   float dots=grain(uv*vec2(41400.,20700.));
   float glow=max(0.,texture2D(night,uv,2.).r-.091);
   vec2 q=uv*vec2(170.,85.)+vec2(time*.038,0.);
   q+=1.25*vec2(grain(q*.31),grain(q*.31+36.));
   float clouds=smoothstep(.52,.83,cloud(q));
   color=vec3(.007,.026,.071)+land*vec3(.12,.23,.36)+lights.b*vec3(.024,.084,.19);
   color+=vec3(.96,.48,.105)*glow*.68+vec3(1.,.68,.245)*city*(1.2+6.8*pow(dots,2.1));
   color=mix(color,vec3(.34,.48,.69)+glow*.45,clouds*.46);
   float line=p.y+.24+.07*sin(p.x*5.+time*.54);
   color+=vec3(.094,.046,.01)*(1.-smoothstep(-.015,.004,line))*(1.-z);
   color+=vec3(1.,.46,.135)*flash.z*(.38+clouds)*exp(-length(p-flash.xy)*6.);
   if(z>.01){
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
 color*=1.-.28*smoothstep(.28,.72,length(v-.5));
 gl_FragColor=vec4(color,1.);
}


