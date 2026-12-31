import assert from 'node:assert/strict'
import * as T from 'three'
import {makeKit,prepare} from './mesh-fixture.mjs'
import {collection,KAR} from './catalog.mjs'
import {registerParts} from './bench-parts.mjs'
import {clipDisplay} from './classic-section.mjs'
import {def} from './sections.mjs'
import {faces} from './faces.mjs'

const rest={stroke:1,head:1,pin:0,lever:0,turn:0,rock:0,travel:0,pad:0,finger:0,dip:0,
 hinge:0,strut:0,catch:0,lateral:0,cross:0,seat:0,sway:0,twist:0,tab:0}
const visible=m=>m.visible&&(!m.parent||visible(m.parent))
for(const [slot,{base:id,code}] of collection.entries()){
 if(id<KAR)continue
 const kit=makeKit(id,slot),view=kit.inside,d=def(slot),space=kit.jointSpace
 prepare(kit,d.items,rest)
 kit.spare=id===KAR?clipDisplay(kit):kit.mag.clone()
 const reg=registerParts(kit,id,code),pin=reg.keys.striker
 const meshes=key=>reg.list.get(key).meshes
 const pose=(s={})=>{
  view.sync({...rest,...s},{stack:d.capacity,lift:-1,damage:[],showMag:true})
  kit.root.updateMatrixWorld(true)
 }
 const fixed=key=>meshes(key).map(o=>o.matrixWorld.toArray())
 function changed(key,axis,value){
  pose()
  const before=fixed(key)
  pose({[axis]:value})
  assert.notDeepEqual(fixed(key),before,code+' '+key+' failed to follow '+axis)
 }
 pose()
 const seen=new Set()
 for(const {node} of view.actors){
  node.traverse(m=>{
   if(!m.isMesh||m.userData.nonSolid)return
   assert.ok(reg.owners.has(m)&&!seen.has(m),code+' duplicate or orphan actor mesh')
   seen.add(m)
  })
 }
 const rod=meshes(pin)[0],attachment=view.actors.find(a=>a.node===rod.parent)
 assert.ok(attachment&&attachment.keys.includes('pin')&&visible(rod),code+' independent rod')
 assert.equal(faces(attachment.node,undefined,o=>reg.owners.get(o)!==pin).positions.length,0)
 const before=fixed(pin),start=rod.getWorldPosition(new T.Vector3())
 view.show(true)
 pose({pad:1})
 assert.ok(visible(rod))
 assert.deepEqual(fixed(pin),before,code+' pad alone displaced the rod')
 pose({pin:1})
 const delta=rod.getWorldPosition(new T.Vector3()).sub(start)
 assert.ok(delta.distanceTo(new T.Vector3(space.pin,0,0))<1e-7,code+' pin travel')
 const end=fixed(pin)
 view.show(false)
 assert.deepEqual(fixed(pin),end)
 assert.ok(visible(rod)&&visible(view.modules[0]))
 changed(reg.keys.puller,'puller',.12)
 if(id===KAR){
  changed('B1','turn',.4)
  changed('E5','lever',.7)
  changed('E8','ejector',.1)
  if(code==='B047'){
   changed('E11','head',.5)
   const still=fixed('E11')
   pose({head:.5,turn:.5})
   assert.deepEqual(fixed('E11'),still)
  }else changed('B9','pad',.5)
 }else{
  const colt=code==='B055',compact=code==='D164'
  pose()
  const guide=colt?'E3':'E4',fixedRod=fixed(guide)
  pose({stroke:.3})
  assert.deepEqual(fixed(guide),fixedRod,code+' fixed guide changed length')
  changed(kit.window.userData.bench,'dip',.5)
  if(colt){
   // The grip backs must meet the finished frame surface, including the
   // drawn bevel. Compare the actual mesh extents in the grip's footprint.
   const bounds=m=>new T.Box3().setFromObject(m,true)
   const walls=meshes('A1').filter(m=>!m.userData.nonSolid).map(bounds)
   for(const key of ['C1','C2']){
    const panel=bounds(meshes(key)[0]),seat=new T.Box3()
    for(const w of walls)if(w.min.y<=panel.max.y&&w.max.y>=panel.min.y&&
     w.min.x<=panel.max.x&&w.max.x>=panel.min.x)seat.union(w)
    const gap=key==='C1'?seat.min.z-panel.max.z:panel.min.z-seat.max.z
    assert.ok(Math.abs(gap)<1e-7,key+' grip-to-frame gap '+gap)
   }
   changed('B1','pad',.4)
   changed('E10','strut',.1)
   changed('E11','strut',.1)
   changed('E14','disconnect',.6)
   changed('E17','hinge',.1)
   assert.deepEqual(reg.groups(kit.releaseButton),['B3'])
   changed('B9','tab',.6)
  }else{
   assert.equal(kit.hammer,undefined)
   changed('E11','lever',.6)
   changed('E9','pillar',.6)
   if(compact){
    pose()
    const frame=fixed('E1')
    pose({pad:1,stroke:.4,finger:-.1})
    assert.deepEqual(fixed('E1'),frame)
   }else changed(reg.keys.hammer,'pad',.4)
  }
 }
 console.log(code,reg.list.size,'parts',view.actors.length,'distinct actors')
}
