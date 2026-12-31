import {com,dot,kinetic,add,norm} from './math.mjs'
import {strainEnergy} from './materials.mjs'

// Read the exact constraint rows before releasing any fractured connection.
// This is signed numerical work. In particular it is NOT fracture heat.
export function measureJoints(lab){
  const raw=lab.world.impulseJoints.raw
  for(const [id,j] of lab.joints){
    if(j.compound)continue // internal rigid stress is not an impulse-joint measurement
    const r=lab.jointMeter.get(id)??{id,work:0,vector:[0,0,0]}
    const work=raw.work_meter(j.handle,0)
    r.work+=work
    r.vector=add(r.vector,[1,2,3].map(i=>raw.work_meter(j.handle,i)))
    lab.jointMeter.set(id,r)
    if(lab.linkById.get(id).type!=='spring')lab.numerical.joints+=work
  }
}
export function jointReadings(lab){
  return [...lab.jointMeter.values()].map(r=>({id:r.id,loss:r.work,impulse:norm(r.vector)}))
}
export function ledger(lab,parts){
  let potential=0,k=0,elastic=0,remaining=0
  if(parts){
    for(const s of parts){
      if(lab.part(s.id).spec.fixed)continue
      potential-=s.mass*dot(lab.design.gravity,s.com)
      k+=s.kinetic
    }
  }else for(const {body:b} of lab.bodies.values()){
    if(b.isFixed())continue
    potential-=b.mass()*dot(lab.design.gravity,com(b))
    k+=kinetic(b)
  }
  for(const l of lab.design.links)elastic+=strainEnergy(lab,l)
  for(const s of lab.stores.values())remaining+=s.state.remaining
  const total=potential+k+elastic+remaining
  const lost=Object.values(lab.loss).reduce((t,s)=>t+s,0)
  const initial=lab.initial??total
  const numerical=lab.numerical.joints+lab.numerical.contact
  const unbalanced=initial+lab.work-total-lost
  return {initial,work:lab.work,kinetic:k,potential,elastic,remaining,total,lost,numerical,unbalanced,residual:unbalanced-numerical}
}
