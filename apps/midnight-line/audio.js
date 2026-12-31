let ac,master,filter,wind,beat=0,next=0
export function enable(){
 if(ac){ac.resume();return}
 ac=new AudioContext()
 master=ac.createGain()
 master.gain.value=.56
 master.connect(ac.destination)
 const buf=ac.createBuffer(1,ac.sampleRate*3,ac.sampleRate)
 const data=buf.getChannelData(0)
 for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1
 const src=ac.createBufferSource()
 src.buffer=buf;src.loop=true
 filter=ac.createBiquadFilter()
 filter.frequency.value=310
 wind=ac.createGain();wind.gain.value=0
 src.connect(filter).connect(wind).connect(master)
 src.start()
}
export function mute(off){
 if(ac)master.gain.setTargetAtTime(off?0:.56,ac.currentTime,.03)
}
function tone(hz,level,decay,attack=.03,end=hz,type='sine'){
 const t=ac.currentTime,osc=ac.createOscillator(),vol=ac.createGain()
 osc.type=type
 osc.frequency.setValueAtTime(hz,t)
 osc.frequency.exponentialRampToValueAtTime(end,t+decay*.62)
 vol.gain.setValueAtTime(0,t)
 vol.gain.linearRampToValueAtTime(level,t+attack)
 vol.gain.exponentialRampToValueAtTime(.0001,t+decay)
 osc.connect(vol).connect(master)
 osc.start();osc.stop(t+decay)
}
export function sound(e,hit){
 if(!ac)return
 if(e.type==='boost')tone(220,.12,1.5,.13,880)
 else if(e.type||!hit)tone(118,.15,.66,.04,43,'triangle')
 else{
   tone(124,.48,1.7,.022,32)
   tone(660,.13,2.1);tone(990,.085,2.6,.1)
 }
}
export function music(s){
 if(!ac)return
 const now=ac.currentTime
 const flying=s.phase==='playing'||s.phase==='demo'
 wind.gain.setTargetAtTime(flying?.54:.12,now,.24)
 filter.frequency.setTargetAtTime(185+Math.min(.54,s.speed)*780+Math.abs(s.bank)*330,now,.2)
 if(!flying||now<next)return
 next=now+.36-s.score*.003
 const chord=[[0,7,14,16],[9,16,19,24],[5,12,16,19],[2,9,14,17]][Math.floor(beat/8)%4]
 const pitch=n=>110*2**(n/12)
 if(beat%8===0)for(const n of chord)tone(pitch(n),.078,4.8,.55)
 if(s.score>=3&&beat%2===0)tone(pitch(chord[0]-12),.18,.82,.065)
 if(s.score>=7)tone(pitch(chord[[0,1,2,1,3,2,1,2][beat%8]]+12),.062,1.21,.036)
 if(s.score>=14&&beat%4===0)tone(95,.25,.42,.01,36)
 if(s.score>=19&&beat%4===3)tone(pitch(chord[2]+24),.035,1.64,.24)
 beat++
}
