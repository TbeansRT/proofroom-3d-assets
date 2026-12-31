import assert from 'node:assert/strict'
import R from '@dimforge/rapier3d-compat/rapier.es.js'
import * as T from 'three'
import {makeKit,prepare} from './mesh-fixture.mjs'
import {probe,sweep,faces} from './faces.mjs'
import {plateContacts} from './plates.mjs'
import {properties} from './materials.mjs'
import {mount} from './motion.mjs'
await R.init()
const z=new T.Vector3(),g=new T.Vector3(0,-28,0)
function exercise(id,change,verify){
 const kit=makeKit(id),items=kit.inside.layout.items,m=mount(id)
 change(kit,items)
 const materials=items.map(properties),damage=items.map(()=>0)
 m.surfaces(materials,damage,items)
 prepare(kit,items,m.sample())
 const p=plateContacts(R,kit,id,[],materials,damage,()=>{})
 m.plates=p
 const run=(n,gravity=g)=>{
  for(let i=0;i<n&&!m.separated;i++)m.advance(z,z,z,gravity)
  return m.sample()
 }
 try{verify(m,p,run,kit)}finally{p.dispose()}
}
// A near-touching button used to cross the outer face on its return
// stroke, then catch the loose tray from behind when dragged away.
exercise(1,kit=>kit.dragD.set(0,0,1),(m,p,run,kit)=>{
 const {home,thickness,travel}=kit.button
 const outer=home[2]-thickness/2-kit.magHome.z-m.socket.depth/2
 m.detach()
 for(const gap of [2e-8,1e-6,2.8e-6]){
  m.releasePad=true
  for(let i=0;i<30;i++)m.advance(z,z,z,g)
  m.releasePad=false
  const held={x:0,d:outer+travel-gap,vx:0,vd:0}
  m.advance(z,z,z,g,held)
  assert.ok(m.buttonHit?.force>0,'returning button must meet the tray')
  const before={...held}
  held.d=-.7;held.vd=-2
  m.dragContact(before,held)
  assert.deepEqual([held.d,held.vd],[-.7,-2],'separating faces cannot pull on each other')
 }
})
for(const id of [0,1]){
 exercise(id,()=>{},(m,p,run,kit)=>{
  // Neither the stock housing nor the feed art intersects the moving group.
  const local=new R.World(z),keys=probe(R,local,faces(kit.releaseButton))
  const q=kit.releaseButton.quaternion,home=kit.releaseButton.position.clone()
  const full=home.clone().addScaledVector(new T.Vector3(...kit.button.direction),kit.button.travel)
  for(const node of [kit.body,kit.inside.modules[1]]){
   node.updateMatrix()
   const fixed=probe(R,local,faces(node,node.matrix))
   assert.equal(sweep(keys,fixed,{p:home,q},{p:full,q}),null)
   for(let i=0;i<=40;i++){
    keys.c.setTranslation(home.clone().lerp(full,i/40))
    assert.ok((keys.c.contactCollider(fixed.c,.004)?.distance??Infinity)>0,'intersecting shell '+id+' '+i)
   }
  }
  local.free()
  const rest=run(240)
  assert.ok(!m.separated,'stock tray fell '+id)
  m.hold(1,1.35)
  const loaded=run(144)
  assert.ok(!m.separated&&loaded.seat<.04,'no resistance to pull '+id)
  assert.ok(loaded.padForce>0&&m.buttonHit?.surface==='trim','no bearing contact '+id)
  assert.ok(Math.abs(p.gap(loaded))<.0001,'marker must be on a contacting face')
  m.release()
  run(60)
  m.releasePad=true
  const free=run(105)
  if(!id)m.hold(1,1.35)
  run(130)
  assert.ok(m.separated,'release did not clear the path '+id)
  console.log({id,rest:rest.seat,held:loaded.seat,force:loaded.padForce,open:free.tab})
 })
 for(const part of ['bearing','contactFace','trim']){
  exercise(id,kit=>kit.root.getObjectByName(part).removeFromParent(),(m,p,run)=>{
   run(160)
   m.hold(1,1.35)
   run(150)
   assert.ok(m.separated,'unexpected support after removing '+part+' '+id)
  })
 }
 exercise(id,(_,items)=>items[6].depth=.75,(m,p,run)=>{
  m.hold(1,1.35)
  run(150,z)
  assert.ok(m.separated,'narrow edit must clear the part '+id)
 })
 exercise(id,()=>{},(m,p,run)=>{
  m.enter(m.socket.mouth-.02,0)
  m.hold(1,0)
  const s=run(180)
  assert.ok(!m.separated&&s.seat<.025,'dragging in must overcome contact '+id)
  m.release()
  run(10)
  for(const side of [.35,-.35,0]){
   m.hold(1,1.4,side)
   const held=run(90)
   assert.ok(!m.separated&&held.padForce>0,'reinserted tray must contact on pull '+id)
   assert.ok(Math.abs(p.gap(held))<.0001)
  }
 })
}
