import assert from 'node:assert/strict'
import R from '@dimforge/rapier3d-compat/rapier.es.js'
import * as T from 'three'
import {makeKit,prepare} from './mesh-fixture.mjs'
import {plateContacts} from './plates.mjs'
import {meshDesc,faces} from './faces.mjs'
import {properties} from './materials.mjs'
import {mount} from './motion.mjs'
await R.init()
const z=new T.Vector3(),g=new T.Vector3(0,-28,0)
for(const id of [0,1]){
 const kit=makeKit(id),items=kit.inside.layout.items,mat=items.map(properties),damage=items.map(()=>0)
 // Negative control. Leave only the exterior push surface on the original actor.
 kit.releaseButton.getObjectByName('bearing').removeFromParent()
 const m=mount(id)
 m.surfaces(mat,damage,items)
 prepare(kit,items,m.sample())
 const p=plateContacts(R,kit,id,[],mat,damage,()=>{})
 m.plates=p
 const world=new R.World(z)
 const collider=o=>world.createCollider(meshDesc(R,faces(o)))
 const a=collider(kit.mag),b=collider(kit.releaseButton)
 function gap(){
  for(const [c,o] of [[a,kit.mag],[b,kit.releaseButton]]){c.setTranslation(o.position);c.setRotation(o.quaternion)}
  return a.contactCollider(b,5)?.distance
 }
 function run(n,gravity=z){
  for(let i=0;i<n;i++)m.advance(z,z,z,gravity)
  const s=m.sample()
  kit.inside.sync(s,{showMag:true,lift:-1,stack:30,damage})
  return s
 }
 try{
  const initial=gap()
  assert.ok(initial>0)
  assert.ok(!m.buttonHit&&!("fit" in m.bounds),'positive gap must never lock')
  m.hold(1,0)
  m.releasePad=true
  const s=run(100)
  assert.equal(s.tab,1)
  const pressed=gap()
  assert.ok(pressed>0&&(id?pressed<initial:Math.abs(initial-pressed)<1e-5))
  assert.equal(s.padForce,0)
  assert.ok(!m.buttonHit)
  m.releasePad=false
  run(100)
  m.release()
  const rest=run(144,g)
  if(id)assert.ok(m.separated,'vertical tray falls without any button input')
  else assert.ok(!m.separated&&rest.seat===0,'no axial drift of a horizontal tray')
  m.enter(0,0)
  m.hold(1,1.4)
  const removed=run(120)
  assert.ok(m.separated&&removed.padForce===0,'pull through an open path')
  // Free sweep straight into each original button, with no housing constraint.
  // Both the reference distance and the contact point use the visible meshes.
  m.release();m.detach()
  if(id)kit.dragD.set(0,0,-1)
  const direct=()=>({x:id?0:-.16,d:id?.13:0,vx:id?0:-30,vd:id?30:0})
  const start={x:0,d:0},held=direct()
  m.dragContact(start,held)
  assert.ok(m.buttonHit&&m.sample().padForce>0)
  assert.ok(Math.abs((id?held.d:-held.x)-initial)<1e-5)
  assert.ok(Math.abs(id?held.vd:held.vx)<.001)
  assert.ok(Math.abs(p.gap(m.sample(),held))<1e-5)
  const away={...start,vx:id?0:1,vd:id?-1:0}
  run(1)
  m.dragContact(held,away)
  assert.ok(!m.buttonHit&&m.sample().padForce===0)
  assert.deepEqual([away.x,away.d],[0,0])
  // Changing only the real button pose changes where contact first occurs.
  m.releasePad=true;run(90)
  const pushed=direct()
  m.dragContact(start,pushed)
  assert.ok(m.buttonHit)
  assert.equal(m.sample().tab,id?0:1,'only the component along the control axis pushes back')
  assert.ok(Math.abs(p.gap(m.sample(),pushed))<1e-5)
  assert.ok(Math.abs((id?pushed.d:-pushed.x)-initial)<1e-5)
  assert.ok(Math.abs(id?pushed.vd:pushed.vx)<.001)
  if(!id)continue
  m.releasePad=true;run(100)
  const gentle=direct()
  if(id)gentle.d=pressed+.002
  else gentle.x=-pressed-.002
  m.dragContact(start,gentle)
  assert.ok(m.sample().tab>0&&m.sample().tab<1)
  assert.ok(Math.abs(p.gap(m.sample(),gentle))<1e-5)
  // Reverse the roles. The moving button must also push a resting tray.
  m.releasePad=false;run(140)
  const at=(initial+pressed)/2
  const still={x:id?0:-at,d:id?at:0,vx:0,vd:0}
  m.releasePad=true
  for(let i=0;i<20&&!m.buttonHit;i++)m.advance(z,z,z,z,still)
  assert.ok(m.buttonHit?.force>0&&still.contact)
  assert.ok((id?-still.vd:still.vx)>0)
  assert.ok(Math.abs(p.gap(m.sample(),still))<1e-5)
  console.log({id,initial,pressed,rest:rest.seat,removed:removed.seat,hit:m.buttonHit})
 }finally{world.free();p.dispose()}
}
