import {createLab} from '../../../engine.mjs'
import R from '../../../native/solver.mjs'
const omit=(o,keys)=>Object.fromEntries(Object.entries(o).filter(([key])=>!keys.includes(key)))
export function captureJS(lab){
  const state=omit(lab,['design','dt','world','events','bodies','sheets','joints','linkById','controls','stores','sensorPoints','previousContacts'])
  const entries=[]
  for (const [id,e] of lab.bodies){
    const {body:b,colliders}=e
    const root=b.root??b
    const entry=omit(e,['spec','geometry','volume','area','material','density','body','colliders','colliderDescs','bounds','envBounds'])
    entries.push([id,entry,root.handle,b.root?{p:b.offset,q:b.basis}:null,root.sweepRadius,root.sweepTick,colliders.map(c=>c.handle)])
  }
  const joints=[...lab.joints].map(([id,j])=>[id,j.compound?null:j.handle])
  const stores=[...lab.stores].map(([id,e])=>[id,e.state])
  return {state,entries,joints,stores}
}
export async function cold(d,dt,raw,js){
  // New, independent lab to supply immutable blueprint-derived geometry. Use
  // binary world handles for every mutable native object, never object order.
  const lab=await createLab(d,{dt})
  const Member=[...lab.bodies.values()].find(e=>e.body.root)?.body.constructor
  const world=R.World.restoreSnapshot(raw)
  const {state,entries,joints,stores}=js
  const previous=lab.world
  Object.assign(lab,state,{world})
  for(const [id,entry,handle,local,sweepRadius,sweepTick,colliders] of entries){
    const e=lab.bodies.get(id),root=world.getRigidBody(handle)
    if(!root)throw Error('body '+id)
    Object.assign(root,{sweepRadius,sweepTick})
    Object.assign(e,entry)
    e.body=local?new Member(root,local,e.props):root
    e.colliders=colliders.map(h=>world.getCollider(h))
    if(e.colliders.some(c=>!c))throw Error('collider '+id)
  }
  for(const [id,s] of stores)lab.stores.get(id).state=s
  lab.joints.clear()
  for(const [id,h] of joints)lab.joints.set(id,h===null?{compound:true}:world.getImpulseJoint(h))
  previous.free()
  return lab
}
