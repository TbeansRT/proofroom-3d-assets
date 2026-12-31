import assert from 'node:assert/strict'
import R from '../physics/rapier.mjs'
import {mount} from './motion.mjs'
import {def} from './sections.mjs'
import {tickets} from './tickets.mjs'
import {properties} from './materials.mjs'
import {shapes} from './dimensions.mjs'
import {makeKit,prepare} from './mesh-fixture.mjs'
import {plateContacts} from './plates.mjs'
import {faces} from './faces.mjs'
import {KAR,COLT,collection} from './catalog.mjs'
await R.init()
const z={x:0,y:0,z:0},g={...z,y:-28}
function check(slot,blocked,run){
 const id=collection[slot].base
 const m=mount(id,null,collection[slot].code),d=def(slot),kit=makeKit(id,slot)
 const {reach,half}=shapes(id)
 const boards=[]
 if(blocked){
  const x=kit.inside.position(0).x+reach-half-.337
  d.items.push({size:1,depth:1,pos:[x,0,0],holes:[],points:[[-.035,-.09],[.035,-.09],[.035,.09],[-.035,.09]]})
 }
 const mat=d.items.map(properties),wear=d.items.map(()=>0)
 m.surfaces(mat,wear,d.items)
 prepare(kit,d.items,m.sample())
 if(blocked){
  const panel=kit.inside.modules[7]
  panel.updateMatrix()
  boards.push({index:7,data:faces(panel,panel.matrix)})
 }
 const plates=plateContacts(R,kit,id,boards,mat,wear,()=>{})
 m.plates=plates
 const bank=tickets(kit.inside.arena(),d.capacity)
 const phases=new Set(),hits=[],ejected=[]
 let shots=0
 function tick(n=85){
  while(n-->0){
   m.classic.inventory(true,bank.ammo,d.capacity)
   plates.contents(bank.view());plates.metrics.hit=null
   m.advance(z,z,z,g)
   if(m.classic.take())bank.addOne()
   const exit=bank.tick(m.sample(),true,plates,m)
   if(plates.metrics.hit)hits.push(plates.metrics.hit)
   if(exit)ejected.push(exit)
   phases.add(bank.view().phase)
   if(bank.hitNow&&bank.score()){shots++;m.shoot()}
  }
  return m.sample()
 }
 function pull(n){m.hold(0,n);tick();m.release();return tick()}
 function press(){m.pressed=true;tick(155);m.pressed=false;return tick()}
 try{tick();run({m,bank,tick,pull,press,phases,hits,ejected,wear,shots:()=>shots})}
 finally{plates.dispose()}
}
for(const [slot,{base:id,name}] of collection.entries()){
 if(id!==KAR&&id!==COLT)continue
 check(slot,true,({m,tick,hits,wear})=>{
  m.hold(0,1)
  const stuck=tick()
  console.log('board',name,stuck.stroke,hits[0]?.key)
  assert.ok(hits.some(hit=>hit.index===7)&&stuck.stroke>.25)
  wear[7]=1
  assert.ok(tick().stroke<.02)
 })
 check(slot,false,({bank,m,pull,press,tick,ejected,shots,phases})=>{
  const count=bank.ammo
  press()
  assert.equal(shots(),0)
  const start=pull(1)
  if(id===KAR){
   assert.ok(start.stroke<.01&&start.charged)
   assert.ok(pull(-1).stroke>.99)
  }
  assert.ok(bank.inGoal&&m.supported)
  assert.equal(bank.view().momentum,null)
  press()
  assert.equal(shots(),1)
  assert.equal(bank.ammo,count-1)
  if(id===KAR){
   assert.equal(ejected.length,0)
   press()
   assert.equal(shots(),1)
   m.classic.start(bank.ammo);m.hold(5,1);tick();m.release()
   assert.equal(bank.ammo,count-1)
   pull(1)
   assert.equal(ejected.length,1)
   assert.equal(ejected[0].used,true)
   m.classic.start(bank.ammo);m.hold(5,1);tick();m.release()
   assert.equal(bank.ammo,count)
   pull(-1)
   press()
   assert.equal(shots(),2)
   pull(1)
   assert.equal(ejected.length,2)
   assert.equal(ejected.at(-1).used,true)
   pull(-1)
   assert.ok(bank.inGoal)
   const before=bank.ammo
   pull(1)
   assert.equal(ejected.length,3,'the full rifle round clears the cutaway too')
   assert.equal(ejected.at(-1).used,false)
   assert.equal(bank.ammo,before-1)
  }else{
   assert.equal(ejected.length,1)
   assert.ok(bank.inGoal&&m.supported)
   for(let i=1;i<count;i++){press();assert.equal(shots(),i+1)}
   assert.equal(bank.ammo,0)
   assert.equal(ejected.length,count)
   assert.equal(m.sample().catch,true)
   bank.replace(count);pull(1)
   assert.ok(bank.inGoal&&!m.sample().catch)
   pull(1)
   assert.equal(ejected.length,count+1,'a full round also clears the cutaway')
   assert.equal(ejected.at(-1).used,false)
   assert.equal(bank.ammo,count-1)
  }
  console.log('cycle',name,shots(),[...phases])
  for(let p=1;p<=5;p++)assert.ok(phases.has(p),'missing phase '+p)
 })
}
console.log('PASS manual and semi-automatic game controls, drawn surfaces and playback')
