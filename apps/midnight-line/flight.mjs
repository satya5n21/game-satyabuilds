export const cities = [
 ['Auckland',-36.85,174.76,0],['Suva',-18.14,178.44,.56],['Sydney',-33.87,151.21,-.4],
 ['Brisbane',-27.47,153.03,-.77],['Tokyo',35.68,139.69,.46],['Beijing',39.9,116.4,.78],
 ['Bangkok',13.76,100.5,-.13],['Dhaka',23.81,90.41,-.68],['Kathmandu',27.72,85.32,.51],
 ['Delhi',28.61,77.21,-.41],['Karachi',24.86,67,.72],['Kabul',34.55,69.21,.19],
 ['Dubai',25.2,55.27,-.78],['Doha',25.29,51.53,.39],['Cairo',30,31.24,-.56],
 ['Paris',48.86,2.35,.67],['London',51.51,-.13,.02],['Praia',14.93,-23.51,-.77],
 ['Rio de Janeiro',-22.91,-43.17,.58],['Halifax',44.65,-63.58,-.22],['New York',40.71,-74,-.8],
 ['Chicago',41.88,-87.63,.78],['Denver',39.74,-104.99,.14],['Los Angeles',34.05,-118.24,-.62]
].map(([name,lat,lon,x],i)=>({name,lat,lon,x,at:i+1}))
export const events=cities.flatMap((c,i)=>{
 const type=['boost','satellite','storm'][i%3]
 return i<2?[c]:[{type,x:type==='boost'?c.x*.75:(cities[i-1].x+c.x)*.5,at:c.at-.5},c]
})
export const clamp=(x,a=-1,b=1)=>Math.min(b,Math.max(a,x))
export function fresh(phase='ready'){
 return {phase,score:0,x:0,target:0,p:0,t:0,elapsed:0,speed:0,modifier:0,remaining:0,index:0,results:[],bank:0}
}
export function advance(s,dt,dir,onEvent){
 s.t+=dt
 if(s.phase==='pullback'){
   if(s.t>3.4)s.phase='end'
   return
 }
 if(s.phase!=='playing'&&s.phase!=='demo')return
 const demo=s.phase==='demo'
 s.elapsed+=dt
 if(dir)s.target=clamp(s.target+dir*dt*1.65)
 s.remaining-=dt
 if(s.remaining<=0)s.modifier=0
 s.speed=demo?1.6:(.205+.135*s.p/24)*(1+s.modifier)
 s.p+=dt*s.speed
 const next=cities[s.results.length]
 if(demo)s.target=next.x
 const dx=(s.target-s.x)*(1-Math.exp(-dt*(demo?12:15)))
 s.x+=dx
 s.bank+=(clamp(dx/dt*.43)-s.bank)*(1-Math.exp(-6*dt))
 while(events[s.index]?.at<=s.p){
   const e=events[s.index++], hit=Math.abs(e.x-s.x)<(e.type ? .24 : .21)
   if(!e.type){
     s.results.push(hit)
     if(hit)s.score++
   }else if(hit&&!demo){
     s.modifier=e.type==='boost'?.6:-.42
     s.remaining=1.08
   }
   if(!e.type||hit&&!demo)onEvent(e,hit)
 }
 if(s.p>=24){s.t=0;s.phase='pullback'}
}
