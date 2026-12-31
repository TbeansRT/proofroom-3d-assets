import assert from 'node:assert/strict'
import {collection,KAR,COLT} from './catalog.mjs'
import {mount} from './motion.mjs'
import {push} from './joint-step.mjs'
import {def} from './sections.mjs'
import {makeKit,prepare} from './mesh-fixture.mjs'
import {clipDisplay} from './classic-section.mjs'
import {registerParts} from './bench-parts.mjs'

const z={x:0,y:0,z:0}
function setup(slot){
 const {base:id,code}=collection[slot]
 const k=makeKit(id,slot)
 k.spare=id===KAR?clipDisplay(k):k.mag.clone()
 const m=mount(id,null,code,k.jointSpace)
 prepare(k,def(slot).items,m.sample())
 const reg=registerParts(k,id,code)
 function remove(...keys){m.assembly=reg.assembly(key=>keys.includes(key))}
 remove()
 function tick(n=1){
  let impact=0,p
  while(n--){m.advance(z,z,z,z);p=m.sample();impact=Math.max(impact,p.impact)}
  return {...p,impact}
 }
 return {k,m,reg,tick,remove}
}

// The two parts on the same pin retain separate rotational coordinates.
for(const [slot,{base,code}] of collection.entries()){
 if(base!==KAR)continue
 const {reg,m,remove}=setup(slot)
 assert.equal(reg.joints.E5.kind,'R')
 assert(m.assembly.catchPad&&m.assembly.padSpring)
 remove('E6')
 assert(!m.assembly.catchPad&&!m.assembly.padSpring,code+' support survived its pin')
 remove('E5')
 assert(m.assembly.active.E6&&m.assembly.active.B3&&!m.assembly.padSpring)
 remove()
 assert(m.assembly.catchPad&&m.assembly.padSpring)
}

// Independent in-plane translations and pitch. Test with impulses only.
for(const [slot,{base,code}] of collection.entries()){
 if(base!==COLT)continue
 const {m,k,reg,tick,remove}=setup(slot)
 const key=reg.layer[3]
 assert.equal(reg.joints[key].kind,'P')
 const actor=k.inside.actors.find(a=>a.node===k.window)
 const response=[]
 for(const axis of ['dip','dipY','tilt']){
  const u=setup(slot),d=u.m.classic.bodies[axis]
  assert(d&&actor.keys.includes(axis),code+' missing '+axis)
  push(d,2)
  const p=u.tick(1)
  assert.ok(p[axis]>0)
  response.push([p.dip,p.dipY,p.tilt])
 }
 for(let i=0;i<3;i++)assert.ok(response[i][i]>response[i].reduce((s,f,j)=>s+(i===j?0:Math.abs(f)),0),code+' coupled coordinates')
 remove(reg.layer[0])
 push(m.classic.bodies.dipY,2)
 assert(tick(1).dipY>0,code+' surviving guide frozen after neighbour removal')
 console.log(code,'P plane response',response.map(r=>r.map(x=>x.toFixed(6)).join('/')))
}

// Identical input and unit surfaces. Compare trajectories, never names or clocks.
const traces=new Set()
for(const [slot,{name,base:id}] of collection.entries()){
 const {m,tick}=setup(slot)
 m.hold(0,1)
 const trace=[]
 for(let i=0;i<120;i++){
  if(i===50){m.release();if(id===KAR)m.hold(0,-1)}
  const p=tick()
  if(i%4===0)trace.push(...[p.stroke,p.pad,p.turn,p.dip,p.pin].map(x=>x==null?null:Math.round(x*1e4)))
 }
 console.log(name,trace.slice(20,25).join('/'))
 traces.add(trace.join())
}
assert.equal(traces.size,collection.length,'same gesture must produce eight different paths')
for(const [slot,{name,base:id,code}] of collection.entries()){
 const {k,m,reg,tick,remove}=setup(slot)
 if(id<KAR){
  assert.equal(k.inside.modules[0].parent,k.root)
  assert.equal(reg.groups(k.window).length,0)
 }
 m.hold(0,1);const back=tick(120);m.release()
 assert.ok(back.stroke<.01,name)
 if(id===KAR){
  assert.ok(back.turn>.98,name)
  m.hold(0,-1);tick(130);m.release()
 }
 const fore=tick(140)
 assert.ok(m.supported,name)
 if(id===COLT)assert.ok(back.dip>.95&&fore.dip<.01,name)
 if(id>=KAR){
  remove(reg.keys.striker)
  m.pressed=true
  assert.equal(tick(110).impact,0,name+' retained an impulse without its actor')
  m.pressed=false;remove();tick(40)
 }
 remove(reg.keys.link??reg.layer[5])
 if(reg.keys.link){
  m.pressed=true
  assert.ok(tick(80).finger<-.1)
  m.pressed=false
 }
 remove(...reg.list.keys())
 const bare=tick(90)
 assert.equal(bare.impact,0)
 assert.equal(bare.contact,0)
 assert.equal(bare.weight,0)
 assert.equal(m.supported,false)
 assert.ok(Object.values(bare).every(x=>typeof x!=='number'||Number.isFinite(x)),code)
}
console.log('PASS eight distinct trajectories, solid display and removed actors')
