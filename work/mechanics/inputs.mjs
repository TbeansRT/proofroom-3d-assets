import {rotate,xyzw,localToWorld,com,sub,norm,at,mul,xyz,add,cross,dot,zero,vec} from './math.mjs'

import {toolLoads} from './handling.mjs'

export function inputDevice(lab,o){
  switch(o.type){
    case 'control':{
      let keys=lab.pressing.get(o.id)
      if(!keys)lab.pressing.set(o.id,keys=new Set())
      if(o.on)keys.add(o.key??'default')
      else keys.delete(o.key??'default')
      return
    }
    case 'grab':
      lab.hands.set(o.key,{id:o.id,point:o.point,target:o.target})
      return
    case 'move':{
      const h=lab.hands.get(o.key)
      if(h)h.target=o.target
      return
    }
    case 'letGo':lab.hands.delete(o.key);return
  }
}
export function drive(lab,dt){
  // All continuous loads sample one physical instant. A second hand must
  // not see the first hand's damping impulse until both have been sampled.
  const loads=[]
  for(const [id,keys] of lab.pressing){
    if(!keys.size)continue
    const c=lab.controls.get(id),b=lab.part(c.body).body
    const vector=c.local?rotate(xyzw(b.rotation()),c.vector):c.vector
    loads.push([c.body,vector,c.point?localToWorld(b,c.point):null,c.type==='torque'])
  }
  for(const h of lab.hands.values()){
    const b=lab.part(h.id).body
    const p=localToWorld(b,h.point),arm=sub(p,com(b))
    // A compliant hand grasps at the actual hit, not at the centre. Scale the
    // damping with the effective point mass, accounting for angular response.
    const i=xyz(b.principalInertia())
    const m=1/(1/b.mass()+norm(arm)**2/Math.min(...i))
    const omega=50
    const error=sub(h.target,p)
    const load=mul(sub(mul(error,omega*omega),mul(at(b,p),2*omega)),m)
    // Smooth finite muscle force (game assumption 160 N). No velocity, position
    // or orientation is prescribed and no gravity compensation is added.
    h.force=mul(load,1/Math.hypot(1,norm(load)/160))
    loads.push([h.id,h.force,p])
  }
  // Loads are integrated by the solver across all its iterations. An
  // actuator held against a stationary stop does not make a fresh impact.
  if(lab.held||lab.tool)toolLoads(lab,dt,loads)
  if(lab.design.fixture?.relay)pressureBench(lab,loads)
  for(const [id,force,point,angular] of loads){
    const e=lab.part(id),b=e.body
    if(b.isFixed())continue
    const a=e.drive??={force:zero,torque:zero,v:xyz(b.linvel()),w:xyz(b.angvel())}
    if(angular)a.torque=add(a.torque,force)
    else{
      a.force=add(a.force,force)
      if(point)a.torque=add(a.torque,cross(sub(point,com(b)),force))
    }
  }
  for(const e of lab.bodies.values())if(e.drive){
    const a=e.drive
    e.body.addForce(vec(a.force),true)
    e.body.addTorque(vec(a.torque),true)
    e.external=add(e.external,mul(a.force,dt))
    e.loaded=true
  }
}
export function finishForces(lab,dt){
  if(lab.relay){
    const r=lab.design.fixture.relay,a=lab.part(r.output).body,b=lab.part(r.support).body
    lab.relay.work+=.5*dt*dot(lab.relay.vector,add(lab.relay.start,sub(at(a,lab.relay.point),at(b,lab.relay.point))))
  }
  for(const e of lab.bodies.values()){
    if(e.drive){
      const {force,torque,v,w}=e.drive
      lab.work+=dt*.5*(dot(force,add(v,xyz(e.body.linvel())))+dot(torque,add(w,xyz(e.body.angvel()))))
      e.drive=null
    }
    // The per-interval force accumulator is owned by this loop. Gravity
    // and all velocities are independent of it and are left untouched.
    if(e.loaded){
      e.body.resetForces(false)
      e.body.resetTorques(false)
      e.loaded=false
    }
  }
}

// External, powered game fixture. The pickup measures last tick's physical
// contact. Its load closes through the second mount at the same world point.
// Removing either end of the coupling opens the force path. No activation,
// pose, link or velocity is written here. Work is part of the external ledger.
function pressureBench(lab,loads){
  const r=lab.design.fixture.relay
  let input=0
  const axis=r.pickup&&rotate(xyzw(lab.part(r.support).body.rotation()),r.pickup)
  for(const c of lab.previousContacts){
    if(axis){
      if(c.pickupImpulse)input+=dot(axis,c.pickupImpulse)
    }else if(c.a===r.a&&c.b===r.b||c.a===r.b&&c.b===r.a)input+=c.normalImpulse
  }
  const connected=r.connections.every(k=>lab.linked(k))
  const demand=connected?r.gain*input/lab.dt:0
  const a=lab.part(r.output).body,b=lab.part(r.support).body
  const magnitude=demand/Math.hypot(1,demand/r.rating)
  const vector=mul(rotate(xyzw(b.rotation()),r.direction),magnitude)
  const point=com(a)
  lab.relay={input,connected,magnitude,vector,point,start:sub(at(a,point),at(b,point)),work:lab.relay?.work??0}
  if(magnitude){
    loads.push([r.output,vector,point])
    loads.push([r.support,mul(vector,-1),point])
  }
}
