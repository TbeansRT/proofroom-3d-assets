import {mount} from './motion.mjs'
import {tickets} from './tickets.mjs'
import assert from 'node:assert/strict'
const z={x:0,y:0,z:0},gravity={x:0,y:-28,z:0}
for(const id of [0,1])for(const escape of [true,false]){
 const g={reach:id?1.03:1.2,span:id?.221:.368,port:id?-1.31:-.032,lip:.96,goal:1,open:true,access:true,escape}
 const m=mount(id);m.resistance=true
 const b=tickets(g,32),out=[]
 const step=n=>{
  for(let j=0;j<n;j++){
   m.advance(z,z,z,gravity)
   const c=b.tick(m.sample(),true)
   if(c)out.push(c)
  }
  return b.view()
 }
 // Reinsert and hold the free tray while testing the other controls.
 const supply=()=>{m.release();if(id){m.enter(0,0);m.hold(1,0)}}
 m.hold(0,1);step(120);supply();step(200);m.pressed=true;step(100);m.pressed=false
 let a=step(640)
 assert.ok(b.failed);assert.equal(a.phase,2);assert.equal(out.length,0)
 const key=a.counter.key
 m.hold(0,.11)
 const near=step(100)
 assert.equal(near.counter.key,key)
 assert.ok(near.counter.x<a.counter.x&&near.counter.x>g.port)
 supply()
 const back=step(240)
 assert.equal(back.counter.key,key);assert.equal(back.ammo,32);assert.equal(out.length,0)
 assert.equal(back.phase,2);assert.equal(b.score(),false)
 m.hold(0,1);step(90);supply();const last=step(160)
 console.log(id,escape,'positions',a.counter.x,near.counter.x,back.counter.x,'exit',out.map(c=>[c.key,c.used]),'remaining',last.ammo,'blocked',b.obstructed)
 if(escape){
  assert.ok(out.length===1&&!out[0].used&&out[0].key===key)
  assert.equal(last.ammo,31)
  assert.equal(last.counter.key,key+1)
 }else{
  assert.ok(b.obstructed);assert.equal(last.counter.key,key)
  assert.equal(out.length,0);assert.equal(last.ammo,32)
 }
}
