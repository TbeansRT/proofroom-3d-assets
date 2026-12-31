import {Box3,Quaternion,Vector3} from 'three'
import {metre} from './connections.mjs'

const v=()=>new Vector3(),q=()=>new Quaternion()
const point=(pose,r)=>r.clone().applyQuaternion(pose.q).add(pose.p)
const spin=(now,then)=>{
 const a=now.q.clone().multiply(then.q.clone().invert())
 const s=Math.hypot(a.x,a.y,a.z)
 return v().set(a.x,a.y,a.z).multiplyScalar(s?2*Math.atan2(s,Math.abs(a.w))*Math.sign(a.w)/s:0)
}

// One relative rotation on an accelerating support. Solve in its frame:
// both ends of the axle are material points of the moving carrier. Moving
// two lab-frame ball joints after the step introduces a fictitious impact.
export function movingHinge(kit,reg,body,world,parts,skins){
 const piece=parts.find(p=>p.actor?.node===kit.wing)
 const {key,actor,tensor,mass,c}=piece
 const {axis,spin:rotor}=kit.wingPivot
 const bearing=reg.joints[key],dt=world.timestep
 const {center,principal,frame}=tensor
 const project=u=>u.clone().applyQuaternion(frame.clone().invert()).multiply(principal).applyQuaternion(frame)
 const inertia=axis.dot(project(axis))+mass*center.clone().cross(axis).lengthSq()
 const vertices=c.shape.vertices
 let radius=0
 for(let i=0;i<vertices.length;i+=3)radius=Math.max(radius,v().fromArray(vertices,i).length())
 const surfaces=[...parts,...skins].filter(p=>p!==piece&&!p.passive)
 let last,prior,connected=false
 const touched=new Set()
 const bounds=new WeakMap()
 function pose(p){
  const {node}=actor
  actor.apply({...p,wing:0})
  const base=q().copy(body.rotation())
  return {q:base.clone().multiply(node.quaternion),p:node.position.clone().applyQuaternion(base).add(body.translation())}
 }
 function worldLoad(pivot,n){
  // The assembly already received the net impulse. Project each contact
  // separately onto the free coordinate using its actual moment arm.
  let torque=0
  world.contactPairsWith(c,d=>world.contactPair(c,d,(m,flipped)=>{
   const dir=v().copy(m.normal()).multiplyScalar(flipped?1:-1)
   for(let i=0;i<m.numContacts();i++){
    const j=m.contactImpulse(i)
    if(!j)continue
    const r=v().copy(flipped?m.localContactPoint2(i):m.localContactPoint1(i))
    r.applyQuaternion(c.rotation()).add(c.translation()).sub(pivot)
    torque+=j*n.dot(r.cross(dir))
   }
  }))
  return torque
 }
 function neighbours(p,origin){
  const near=[]
  for(const part of surfaces){
   if(!part.c.isEnabled())continue
   const {shape}=part.c
   let box=bounds.get(shape)
   if(!box){box=new Box3().setFromArray(shape.vertices);bounds.set(shape,box)}
   let frame
   if(part.actor){
    part.actor.apply(p)
    const node=part.actor.node
    frame={p:node.position,q:node.quaternion}
   }else frame=part.last??part.local
   if(!frame||!frame.q)continue
   const pos=origin.clone().sub(frame.p).applyQuaternion(q().copy(frame.q).invert())
   if(box.distanceToPoint(pos)<=radius)near.push({part,shape,...frame})
  }
  return near
 }
 function collision(walls,origin,base,start,step){
  let hit
  const rotation=angle=>base.clone().multiply(q().setFromAxisAngle(axis,angle))
  const at=rotation(start+step),n=axis.clone().applyQuaternion(base)
  const eps=radius*2**-19
  for(const {part,shape,p,q:orient} of walls){
   const query=angle=>c.shape.contactShape(origin,angle,shape,p,orient,0)
   const h=query(at)
   if(!h||h.distance>=-eps)continue
   const initial=query(rotation(start))
   if(initial?.distance< -eps){
    // A moving wall can overtake the hinge even while its free angle
    // decreases. Recover the moving boundary from its actual normal.
    // At a sharp edge the deepest triangle may have no angular lever
    // at all. Bracket the nearest separation, then read its face normal.
    const cleared=change=>{
     const m=query(rotation(start+change))
     return !m||m.distance>=-eps
    }
    let best
    for(const sign of [-1,1]){
     let outside=sign*Math.abs(initial.distance)/radius
     while(Math.abs(outside)<2*Math.PI&&!cleared(outside))outside*=2
     if(Math.abs(outside)>=2*Math.PI)continue
     let inside=0
     while(Math.abs(outside-inside)*radius>eps){
      const trial=(outside+inside)/2
      if(cleared(trial))outside=trial
      else inside=trial
     }
     if(best&&Math.abs(best.correction)<Math.abs(outside))continue
     const touch=query(rotation(start+inside))
     const r=v().copy(touch.point1).sub(origin),tangent=n.clone().cross(r)
     const j=tangent.dot(touch.normal2)
     if(j*sign>0)best={part,t:0,j,tangent,depth:-initial.distance,correction:outside}
    }
    if(best&&(best.correction-step)*best.j>0&&(!hit||hit.t>0||Math.abs(hit.correction)<Math.abs(best.correction)))hit=best
    continue
   }
   let lo=0,hi=1
   while((hi-lo)*Math.abs(step)*radius>eps){
    const mid=(lo+hi)/2,m=query(rotation(start+mid*step))
    if(m&&m.distance< -eps)hi=mid
    else lo=mid
   }
   // The far side of a narrow contact can have the opposite normal.
   // Only the entering face supplies the incident angular velocity.
   const onset=query(rotation(start+hi*step))
   const tangent=n.clone().cross(v().copy(onset.point1).sub(origin))
   const j=tangent.dot(onset.normal2)
   if(j*step>=-eps)continue
   if(!hit||lo<hit.t)hit={part,t:lo,j,tangent,depth:-h.distance}
  }
  return hit
 }
 function turn(p,origin,base){
  const walls=neighbours(p,origin)
  // Bound chord error at the most distant vertex by the solver tolerance.
  const tolerance=world.integrationParameters.normalizedAllowedLinearError*world.lengthUnit
  const arc=2*Math.acos(1-tolerance/radius)
  const steps=Math.max(1,Math.ceil(Math.abs(rotor.v)*dt/arc))
  for(let i=0;i<steps;i++){
   const sweep=rotor.v*dt/steps
   const hit=collision(walls,origin,base,rotor.x,sweep)
   if(!hit){rotor.x+=sweep;continue}
   const {part,t,j,tangent,depth,correction=0}=hit
   const rate=correction/dt
   const normal=Math.abs(j),slip=Math.sqrt(Math.max(0,tangent.lengthSq()-j*j))
   const mu=(c.friction()+part.c.friction())/2,e=(c.restitution()+part.c.restitution())/2
   const impulse=Math.abs(rotor.v-rate)*(1+e)*inertia/(normal+mu*slip)
   for(const a of [piece,part]){
    touched.add(a)
    a.normalImpulseSI=(a.normalImpulseSI??0)+impulse*metre
    a.penetrationSI=Math.max(a.penetrationSI??0,depth*metre)
   }
   rotor.x+=sweep*t
   rotor.v=rate-e*(rotor.v-rate)
   rotor.x+=correction*(1-1/steps)+rotor.v*(1-t)*dt/steps
  }
 }
 // The rigid island has already received the external impulse. Account
 // for the change in orbital and spin momentum of the relative DOF once.
 function exchange(at,angle,dw){
  const orientation=at.q.clone().multiply(q().setFromAxisAngle(axis,angle))
  const arm=center.clone().applyQuaternion(orientation)
  const impulse=axis.clone().applyQuaternion(at.q).cross(arm).multiplyScalar(mass*dw)
  body.applyImpulseAtPoint(impulse,arm.add(at.p),true)
  body.applyTorqueImpulse(project(axis).applyQuaternion(orientation).multiplyScalar(dw),true)
 }
 function clear(){
  for(const part of touched)part.normalImpulseSI=part.penetrationSI=0
  touched.clear()
 }
 function solve(p,hand){
  clear()
  if(!connected||!c.isEnabled())return
  const now=pose(p)
  last??=now;prior??=last
  const axisWorld=axis.clone().applyQuaternion(last.q)
  const orient=last.q.clone().multiply(q().setFromAxisAngle(axis,rotor.x))
  const r=center.clone().applyQuaternion(orient)
  const fixed=center.clone().applyAxisAngle(axis,rotor.x)
  const dv=point(now,fixed).add(point(prior,fixed)).addScaledVector(point(last,fixed),-2).divideScalar(dt)
  // Acceleration at the mass centre plus the rotational part of the
  // inertia tensor. Forces use scene units here, SI only at the monitor.
  const dw=spin(now,last).sub(spin(last,prior)).divideScalar(dt).applyQuaternion(orient.clone().invert())
  const load=v().copy(world.gravity).multiplyScalar(dt).sub(dv).multiplyScalar(mass)
  let moment=axisWorld.dot(r.cross(load))-axis.dot(project(dw))+worldLoad(last.p,axisWorld)
  if(hand){
   const arm=hand.arm.clone().applyQuaternion(orient)
   const at=last.p.clone().add(arm),tangent=axisWorld.clone().cross(arm)
   const speed=point(now,hand.arm.clone().applyAxisAngle(axis,rotor.x)).sub(at).divideScalar(dt).addScaledVector(tangent,rotor.v)
   const k=36
   const impulse=hand.p.clone().sub(at).multiplyScalar(k*k).addScaledVector(speed,-2*k).addScaledVector(world.gravity,-1)
    .multiplyScalar(mass*dt/(1+k*dt)**2)
   body.applyImpulseAtPoint(impulse,at,true)
   moment+=tangent.dot(impulse)
  }
  const before=rotor.v,angle=rotor.x
  rotor.v+=moment/inertia
  const {node}=actor
  bearing.anchor=node.position.clone()
  bearing.direction=axis.clone().applyQuaternion(node.quaternion)
  turn(p,node.position.clone(),node.quaternion.clone())
  if(before||rotor.v){
   exchange(last,angle,before)
   exchange(now,rotor.x,-rotor.v)
  }
  prior=last;last=now
 }
 return {key,b:body,solve,
  connect(a){
   clear()
   connected=a.active[key]
   if(!connected)last=prior=null
   if(connected&&!last){
    bearing.anchor=actor.node.position.clone()
    bearing.direction=axis.clone().applyQuaternion(actor.node.quaternion)
   }
  },
  receive(e){
   const incoming=e.key===key?e:e.attached?.find(child=>child.key===key)
   if(!incoming||!connected)return
   // The arriving body still has its measured spin after the axial
   // constraint closes. Project onto the physical axle in world space.
   const n=bearing.direction.clone().applyQuaternion(body.rotation())
   rotor.v=v().copy(incoming.b.angvel()).sub(body.angvel()).dot(n)
   const base=q().copy(body.rotation())
   const origin=bearing.anchor.clone().applyQuaternion(base).add(body.translation())
   exchange({p:origin,q:base.multiply(kit.window.quaternion)},rotor.x,-rotor.v)
  },
  arm(at){return at.clone().sub(c.translation()).applyQuaternion(q().copy(c.rotation()).invert())}
 }
}
