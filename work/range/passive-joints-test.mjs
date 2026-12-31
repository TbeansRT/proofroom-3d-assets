import assert from 'node:assert/strict'
import * as T from 'three'
import R from '../physics/rapier.mjs'
import {makeKit,prepare} from './mesh-fixture.mjs'
import {collection,KAR} from './catalog.mjs'
import {registerParts} from './bench-parts.mjs'
import {clipDisplay} from './classic-section.mjs'
import {def} from './sections.mjs'
import {faces,meshDesc,looseFaces} from './faces.mjs'
import {mount} from './motion.mjs'
import {weigh,sheetDensity} from './island.mjs'
import {passiveJoints} from './passive-joints.mjs'
import {scaleWorld,gravity,metre} from './connections.mjs'
import {looseShape} from './bench-shapes.mjs'

await R.init()
const v=(...p)=>new T.Vector3(...p)
const expected={
 C049:'B5 B6 C2',C065:'A5 B6 C2 C3 C4',C027:'A6 A10 B6 B14 C4 D2 D6',B055:'B7 B8 C1 C2 C8',
 B047:'B5 B6 C6 C7 C8 C11 D2 D4 D5 D7 D8',D074:'B5 B6',D164:'B5',D181:'B5 B6'
}
for(const [slot,{base:id,code}] of collection.entries()){
 const kit=makeKit(id,slot),view=kit.inside
 const motion=mount(id,null,code,kit.jointSpace)
 prepare(kit,def(slot).items,motion.sample())
 kit.spare=id===KAR?clipDisplay(kit):kit.mag.clone()
 const reg=registerParts(kit,id,code),list=[]
 const world=scaleWorld(new R.World(v(0,-gravity/metre,0))),queue=new R.EventQueue(true)
 world.timestep=1/240
 const body=world.createRigidBody(R.RigidBodyDesc.dynamic().setGravityScale(0))
 function add(node,index,stretch){
  for(const key of reg.groups(node)){
   const data=faces(node,undefined,m=>reg.owners.get(m)===key)
   if(!data.indices.length)continue
   const shapes=stretch?[meshDesc(R,data)]:looseFaces(node,node.scale,m=>reg.owners.get(m)===key).flatMap(part=>{
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.BufferAttribute(part.positions,3))
    geo.setIndex(new T.BufferAttribute(part.indices,1))
    return looseShape(R,geo,v(1,1,1),key===reg.pack,false,reg.joints[key]?.kind==='R')
   })
   for(const desc of shapes){
    const c=world.createCollider(desc.setTranslation(...node.position.toArray()).setRotation(node.quaternion),body)
    list.push({c,index,key,actor:view.actors.find(a=>a.node===node),local:{p:node.position,q:node.quaternion}})
   }
  }
 }
 add(kit.body,-1);add(view.stops,-1)
 for(let i=1;i<=4;i++)add(view.modules[i],i)
 for(const a of view.actors)add(a.node,a.index,a.stretch)
 weigh(list,[],sheetDensity)
 body.recomputeMassPropertiesFromColliders()
 const mass=body.mass(),count=world.colliders.len()
 const joint=passiveJoints({kit,reg,body,world,R})
 const remount=key=>{
  for(const p of list)p.c.setEnabled(p.key!==key)
  joint.remount(reg.assembly(k=>k===key))
 }
 joint.mount(list)
 remount()
 const keys=expected[code]?.split(' ')??[]
 const moving=new Set(list.filter(p=>p.passive).map(p=>p.c.parent()))
 const relative=kit.wing?['B6']:[]
 assert.equal(moving.size+relative.length,keys.length,code)
 assert.equal(world.colliders.len(),count)
 const links=keys.filter(k=>reg.joints[k].kind!=='L'&&!relative.includes(k)).length
 assert.equal(world.impulseJoints.len(),links)
 assert.ok(Math.abs([...moving].reduce((m,b)=>m+b.mass(),body.mass())-mass)<2e-6)
 for(const key of keys){
  const j=reg.joints[key]
  if(relative.includes(key)){
   assert.equal(j.kind,'R')
   assert.ok(j.anchor.isVector3&&Math.abs(j.direction.length()-1)<1e-6)
   assert.ok(list.some(p=>p.key===key&&p.actor.node===kit.wing&&p.c.mass()>0))
   continue
  }
  assert.ok(joint.has(key))
  if(j.kind==='L')assert.ok(!j.anchor&&!j.direction)
  else assert.ok(j.anchor.isVector3&&Math.abs(j.direction.length()-1)<1e-6)
  assert.ok(list.some(p=>p.key===key&&p.passive&&p.c.parent().mass()>0))
 }
 const initial=joint.snapshot()
 assert.deepEqual(joint.unseated(),[])
 function step(){
  if(kit.wing){
   joint.advance(motion.sample())
   const p=list.find(p=>p.actor?.node===kit.wing)
   p.actor.apply(motion.sample())
   p.c.setTranslationWrtParent(kit.wing.position);p.c.setRotationWrtParent(kit.wing.quaternion)
  }
  joint.before();world.step(queue);joint.after();joint.sync()
  kit.root.updateMatrixWorld(true)
 }
 for(let i=0;i<6;i++)step()
 // The base solver now owns every loaded contact and its torque.
 let impulse=0
 for(const {c,passive} of list)if(passive)world.contactPairsWith(c,d=>world.contactPair(c,d,m=>{
  for(let j=0;j<m.numContacts();j++){
   assert(Number.isFinite(m.contactDist(j))&&m.contactImpulse(j)>=0)
   impulse+=m.contactImpulse(j)
  }
 }))
 if(keys.length)assert(impulse>0,code+' missing native reactions')
 if(code==='C027'){
  const angle=motion.sample().wing
  assert.ok(Number.isFinite(angle)&&angle!==0,'gravity rotates the relative hinge')
  remount('B5')
  step()
  assert.equal(motion.sample().wing,angle,'no torque from a removed support')
  assert.equal(list.find(p=>p.key==='B6').normalImpulseSI??0,0)
  remount()
  remount('D7')
  assert.equal(world.impulseJoints.len(),links-1,'D2 loses D7 but keeps D6')
  step();remount()
  assert.equal(world.impulseJoints.len(),links)
 }
 if(code==='C065'){
  const cam=new T.OrthographicCamera(-6,6,4,-4,.01,30)
  cam.position.z=12;cam.updateMatrixWorld()
  const canvas={getBoundingClientRect:()=>({left:0,top:0,width:1200,height:800}),setPointerCapture(){}}
  const event={pointerId:1,button:0,clientX:300,clientY:428}
  const item=list.find(p=>p.key==='C2'),start=joint.snapshot().C2.local[12]
  assert.ok(joint.begin(event,cam,canvas))
  assert.ok(joint.move({...event,clientX:386},cam,canvas))
  assert.equal(joint.snapshot().C2.local[12],start)
  for(let i=0;i<15;i++)step()
  assert.ok(joint.end(event))
  assert.ok(joint.snapshot().C2.local[12]>start)
  const b=item.c.parent(),base=reg.list.get('C2').loose[0]
  const before=joint.snapshot().C2.local
  joint.sync(initial)
  assert.deepEqual(joint.snapshot().C2.local,before,'replay is display-only')
  joint.sync();kit.root.updateMatrixWorld(true)
  const pivot=base.matrixWorld.clone().invert().multiply(kit.root.matrixWorld)
  const target=v(.01,-.02,.03),velocity=v(.23,-.04,.51)
  const loose=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(...target.toArray()).setLinvel(...velocity.toArray()))
  remount('C2')
  assert.ok(!b.isEnabled()&&!joint.velocities('C2',v()))
  remount()
  assert.ok(joint.transfer({key:'C2',slot:reg.list.get('C2'),pivot,b:loose}))
  assert.ok(!b.isValid())
  assert.equal(world.colliders.len(),count)
  assert.equal(world.impulseJoints.len(),keys.length)
  assert.ok(joint.velocities('C2',item.c.parent().worldCom()).linear.distanceTo(velocity)<1e-6)
  const actual=v().copy(item.c.parent().translation()).sub(v().fromArray(before,12))
  assert.ok(actual.distanceTo(target)<1e-5)
  step()
 }
 for(const part of Object.values(joint.snapshot()))assert.ok(part.local.every(Number.isFinite))
 joint.dispose()
 assert.equal(world.impulseJoints.len(),0)
 queue.free();world.free()
 console.log(code,keys.length,'independent bearings')
}
