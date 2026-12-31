import assert from 'node:assert/strict'
import {mount} from './motion.mjs'
import {tickets} from './tickets.mjs'
import {metre,gravity} from './connections.mjs'

const z={x:0,y:0,z:0},g={x:0,y:-gravity/metre,z:0}
for(const id of [0,1])for(const mode of [1,2,0]){
 const m=mount(id),bank=tickets({reach:id?1.03:1.2,span:id?.221:.368,port:id?-1.31:-.032,lip:.96,goal:1,open:true,access:true,escape:true},30)
 const step=n=>{
  let hits=0
  while(n--){
   m.advance(z,z,z,g)
   bank.tick(m.sample(),true,null,m)
   if(bank.hitNow&&bank.score()){hits++;m.shoot()}
  }
  return hits
 }
 m.preset=mode
 m.hold(0,1);step(100);m.release()
 m.hold(1,0);step(120)
 assert.ok(m.supported)
 for(let trial=0;trial<2;trial++){
  m.pressed=true
  const n=step(244),s=m.sample()
  assert.equal(m.pressed,true,'a contact must never change the held input')
  if(mode===0)assert.ok(n>=4)
  else assert.equal(n,mode===1?1:3)
  m.pressed=false
  assert.deepEqual(m.sample(),s)
  step(200)
  assert.ok(m.supported)
  console.log('input',id,mode,trial,n,s.selector)
 }
}
