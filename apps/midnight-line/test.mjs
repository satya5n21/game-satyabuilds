import assert from 'node:assert/strict'
import {fresh,advance,cities} from './flight.mjs'
for(const route of ['perfect','miss','demo','idle']){
 let s=fresh(route==='demo'?'demo':'playing')
 let contacts=0
 for(let i=0;i<7200&&s.phase!=='end';i++){
  if(route==='perfect')s.target=cities[s.results.length]?.x??0
  if(route==='miss')s.target=1
  advance(s,1/60,0,()=>contacts++)
 }
 console.log(route,s.phase,s.elapsed,s.score,contacts)
 assert.equal(s.phase,'end')
 assert.equal(s.results.length,24)
 if(route==='perfect'||route==='demo')assert.equal(s.score,24)
 if(route==='miss')assert.equal(s.score,0)
 if(route==='demo')assert(Math.abs(s.elapsed-15)<.02)
 assert.equal(fresh('playing').score,0)
}

