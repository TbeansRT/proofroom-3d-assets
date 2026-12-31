import assert from 'node:assert/strict'
import R from '@dimforge/rapier3d-compat/rapier.es.js'
import * as T from 'three'
import {makeKit,prepare} from './mesh-fixture.mjs'
import {plateContacts} from './plates.mjs'
import {properties} from './materials.mjs'
import {mount} from './motion.mjs'
import {tickets} from './tickets.mjs'
await R.init()
const z=new T.Vector3(),g=new T.Vector3(0,-28,0)
for(const id of [0,1]){
 const kit=makeKit(id)
 for(const shift of [0,-2.25]){
  const m=mount(id),items=kit.inside.layout.items
  items[2].pos[0]=shift
  const damage=items.map(()=>0),mats=items.map(properties)
  m.surfaces(mats,damage,items)
  prepare(kit,items,m.sample())
  const contacts=plateContacts(R,kit,id,[],mats,damage,()=>{})
  const b=tickets(kit.inside.arena(),32)
  m.plates=contacts
  const hits=new Set()
  let used=0
  function step(n){
   for(let j=0;j<n;j++){
    contacts.contents(b.view())
    contacts.metrics.hit=null
    m.advance(z,z,z,g)
    b.tick(m.sample(),true,contacts,m)
    if(b.hitNow&&b.score()){m.shoot();used++}
    const h=contacts.metrics.hit
    if(h)hits.add(h.key+'-'+h.index)
   }
  }
  try{
   if(!shift)for(const dir of [1,-1]){
    const held={x:0,d:1.1,vx:-dir*2,vd:0}
    contacts.carried(held,dir*1.2,'x','vx',held.vx,m.sample())
    assert.equal(contacts.metrics.hit.key,'carry')
    assert.ok(held.contact&&dir*held.x>m.socket.width)
    held.x=0;held.d=4.55
    contacts.carried(held,dir*1.2,'x','vx',held.vx,m.sample())
    assert.equal(held.x,0)
   }
   step(10);m.hold(0,1);step(56)
   const travel=m.sample().stroke
   if(shift){
    assert.ok(hits.has('stroke-2'))
    assert.ok(travel>.5&&travel<.8)
    console.log(id,'contact on translated stationary surface',travel)
   }else{
    assert.ok(travel<0)
    m.release();m.hold(1,0);step(80);m.pressed=true;step(80);m.pressed=false;step(100)
    assert.ok(used>0&&m.supported)
    assert.equal(hits.size,0)
    console.log(id,'open geometry, stack, normal cycle, spare versus seated mesh passed')
   }
  }finally{contacts.dispose()}
 }
}
