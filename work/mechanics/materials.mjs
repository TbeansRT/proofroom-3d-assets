import {xyz,xyzw,add,sub,mul,dot,cross,norm,at,com,inv,rotate,identity,vec,unit,angularMobility} from './math.mjs'
import R from './native/solver.mjs'
import {endpoints,alterLink} from './links.mjs'

// Signed twist of B relative to A around the declared local hinge axis.
// Use a projected reference direction so the angle remains defined at pi.
function twist(lab,l){
  const u=l.axis,side=unit(cross(u,Math.abs(u[0])<.8?[1,0,0]:[0,1,0]))
  const a=lab.part(l.a),b=lab.part(l.b)
  const ref=rotate(inv(b.spec.q??identity),rotate(a.spec.q??identity,side))
  const now=rotate(inv(xyzw(a.body.rotation())),rotate(xyzw(b.body.rotation()),ref))
  return Math.atan2(dot(u,cross(side,now)),dot(side,now))
}
export function prepareMaterials(lab){
  lab.bends=new Map()
  lab.seams=new Map()
  lab.loss={impact:0,slip:0,damping:0,fracture:0,plastic:0,removed:0}
  for(const e of lab.bodies.values()){
    e.surface={heat:0,wear:0,friction:e.material.friction}
  }
  for(const l of lab.design.links){
    if(l.bend)lab.bends.set(l.id,{angle:twist(lab,l),rest:l.bend.rest??0,plastic:0,torque:0})
    if(l.fracture||l.tear)lab.seams.set(l.id,{damage:0,broken:false})
  }
}
function elongation(lab,l){
  const [a,b]=endpoints(lab,l)
  return norm(sub(b,a))-l.rest
}
export function strainEnergy(lab,l){
  if(!lab.linked(l.id))return 0
  if(l.type==='spring')return .5*l.stiffness*elongation(lab,l)**2
  if(l.bend){
    const s=lab.bends.get(l.id)
    return .5*l.bend.stiffness*(s.angle-s.rest)**2
  }
  return 0
}
// For relative rotation (a-b)^2 <= 2(a^2+b^2). Sum each body's
// incident stiffnesses and dampers in inverse-inertia units. This bounds
// the largest oscillator, even when adjacent hinges share a body.
// Semi-implicit Euler stability requires h² K + 2 h D < 4. Use half
// the marginal interval for temporal resolution. No body is immobilised.
function subdivisions(dt,k,d){
  return Math.max(1,Math.ceil(dt*(d+Math.sqrt(d*d+4*k))/2))
}
// Inertia eigenvalues are constant on a rigid island, including after
// restoring a checkpoint. Re-evaluate the bound when an island is split.
// A very stiff mode can use a compliant row in the coupled velocity solve.
function stiff(lab,l){
  let mobility=0
  for(const id of [l.a,l.b]){
    const e=lab.part(id).body,b=e.root??e
    if(!b.isFixed())mobility+=1/Math.min(...xyz(b.principalInertia()))
  }
  return subdivisions(lab.dt,l.bend.stiffness*mobility,l.bend.damping*mobility)>lab.world.numSolverIterations
}
export function flexIntervals(lab){
  if(!lab.bends.size)return 1
  const rows=new Map()
  let k=0,d=0
  for(const id of lab.bends.keys()){
    if(!lab.linked(id))continue
    const l=lab.linkById.get(id)
    if(stiff(lab,l))continue
    for(const key of [l.a,l.b]){
      const b=lab.part(key).body
      if(b.isFixed())continue
      // A torque on a mounted member loads its complete rigid island.
      // The hinge direction still belongs to the member's local frame.
      const carrier=b.root??b
      const row=rows.get(carrier.handle)??[0,0]
      const r=2*angularMobility(carrier,rotate(xyzw(b.rotation()),l.axis))
      row[0]+=r*l.bend.stiffness
      row[1]+=r*l.bend.damping
      rows.set(carrier.handle,row)
      k=Math.max(k,row[0]);d=Math.max(d,row[1])
    }
  }
  return subdivisions(lab.dt,k,d)
}
export function loadMaterials(lab,dt){
  // Elastic torque and damping are equal and opposite. A released hinge
  // transmits neither. No angle is written to a rigid body.
  const loads=[]
  for(const [id,s] of lab.bends){
    s.torque=0
    if(!lab.linked(id))continue
    const l=lab.linkById.get(id),p=l.bend
    const a=lab.part(l.a).body,b=lab.part(l.b).body
    const axis=rotate(xyzw(a.rotation()),l.axis)
    const rate=dot(sub(xyz(b.angvel()),xyz(a.angvel())),axis)
    s.start=s.angle
    if(stiff(lab,l)){
      // Time-centred spring: tau = -k (theta-rest+h*omega/2) - d*omega.
      // The compliant velocity row is the solver's spring API. It applies
      // finite opposite torques even against a contact, with no pose target.
      // Use unwrapped strain, including full turns and plastic deformation.
      const joint=lab.joints.get(id),c=p.damping+dt*p.stiffness/2
      joint.configureMotorModel(R.MotorModel.ForceBased)
      joint.configureMotorVelocity(-p.stiffness*(s.angle-s.rest)/c,c)
      continue
    }
    // Use the predicted midpoint strain so a rotating leaf cannot do a
    // full step of work at the previous angle.
    s.torque=-p.stiffness*(s.angle-s.rest+rate*dt/2)-p.damping*rate
    s.damping=p.damping*rate
    loads.push([lab.part(l.a),lab.part(l.b),mul(axis,s.torque)])
  }
  for(const [a,b,t] of loads){
    if(!b.body.isFixed()){b.body.addTorque(vec(t),true);b.loaded=true}
    if(!a.body.isFixed()){a.body.addTorque(vec(mul(t,-1)),true);a.loaded=true}
  }
  for(const l of lab.design.links){
    if(l.type==='spring'&&lab.linked(l.id))lab.springs.set(l.id,elongation(lab,l))
  }
  for(const e of lab.bodies.values()){
    e.origin=com(e.body)
    if(lab.stores.size)e.rotation=xyzw(e.body.rotation())
    e.u=xyz(e.body.linvel());e.omega=xyz(e.body.angvel())
    e.sliding=0
  }
}
function heat(a,b,joules){
  a.surface.heat+=joules/2
  b.surface.heat+=joules/2
}
function finishBends(lab,dt){
  for(const [id,s] of lab.bends){
    const l=lab.linkById.get(id),p=l.bend
    const delta=twist(lab,l)-s.angle
    s.angle+=Math.atan2(Math.sin(delta),Math.cos(delta))
    if(!lab.linked(id))continue
    const implicit=stiff(lab,l),before=s.start-s.rest
    if(implicit){
      const j=lab.joints.get(id),flip=lab.part(l.b).body.isFixed()?-1:1
      s.torque=flip*lab.world.impulseJoints.raw.work_meter(j.handle,4)/dt
      s.damping=p.damping*(s.angle-s.start)/dt
    }
    // Perfectly plastic rest-angle evolution, not a mechanical end-stop.
    const elastic=s.angle-s.rest
    if(p.yieldTorque!==undefined&&Math.abs(p.stiffness*elastic)>p.yieldTorque){
      const recoverable=Math.sign(elastic)*p.yieldTorque/p.stiffness
      const slip=elastic-recoverable
      s.rest+=slip
      if(!s.plastic)lab.changes.push({type:'yield',id,slip})
      s.plastic+=Math.abs(slip)
      lab.loss.plastic+=p.yieldTorque*Math.abs(slip)
      if(implicit)lab.numerical.joints-=p.yieldTorque*Math.abs(slip)
    }
    const d=Math.max(0,s.damping*(s.angle-s.start))
    // Raw joint work is signed kinetic loss. Count elastic storage and
    // dissipated heat only once, leaving integration error under numerical.
    if(implicit)lab.numerical.joints-=.5*p.stiffness*((s.angle-s.rest)**2-before**2)+d
    lab.loss.damping+=d
    heat(lab.part(l.a),lab.part(l.b),d)
  }
  for(const [id,initial] of lab.springs){
    const l=lab.linkById.get(id)
    const extension=elongation(lab,l)
    const d=l.damping*(extension-initial)**2/dt
    lab.loss.damping+=d
    heat(lab.part(l.a),lab.part(l.b),d)
    // The two end bodies always remain. Only the strained bond fails.
    if(l.tear&&extension>0){
      const energy=strainEnergy(lab,l)
      if(energy>=l.tear.energy){
        const seam=lab.seams.get(id)
        seam.damage=l.tear.energy;seam.broken=true
        lab.loss.fracture+=l.tear.energy
        lab.loss.impact+=energy-l.tear.energy
        heat(lab.part(l.a),lab.part(l.b),energy-l.tear.energy)
        alterLink(lab,{type:'detach',id,reason:'接头拉断'})
        lab.changes.push({type:'fracture',id,energy,parts:[l.a,l.b]})
      }
    }
  }
  lab.springs.clear()
}
function atStart(e,p){
  return add(e.u,cross(e.omega,sub(p,e.origin)))
}
function absorb(lab,a,b,work){
  if(!work)return
  // Each impact has a single budget. Only breakable bonds on one side
  // of this interface share it. An intact neighbour has no damage field.
  const adjacent=[]
  for(const [id,s] of lab.seams){
    const l=lab.linkById.get(id)
    if(!l.fracture||!lab.linked(id)||s.broken)continue
    const onA=a.spec.id===l.a||a.spec.id===l.b
    const onB=b.spec.id===l.a||b.spec.id===l.b
    if(onA!==onB)adjacent.push({l,s})
  }
  let remainder=work
  for(const {l,s} of adjacent){
    const used=Math.min(work/adjacent.length,l.fracture.energy-s.damage)
    s.damage+=used;remainder-=used
    lab.loss.fracture+=used
    if(s.damage>=l.fracture.energy){
      s.broken=true
      alterLink(lab,{type:'detach',id:l.id,reason:'接缝断裂'})
      lab.changes.push({type:'fracture',id:l.id,energy:s.damage,parts:[l.a,l.b]})
    }
  }
  lab.loss.impact+=remainder
  heat(a,b,remainder)
}
export function finishMaterials(lab,loads,dt){
  finishBends(lab,dt)
  for(const c of loads){
    if(!c.normalImpulse||!c.point)continue
    const a=lab.part(c.a),b=lab.part(c.b),p=c.site
    const dv=sub(atStart(a,p),atStart(b,p)),end=sub(at(a.body,p),at(b.body,p))
    const vn=dot(dv,c.normal),final=dot(end,c.normal)
    c.closingSpeed=vn
    // The signed work meter uses the solver Jacobians at each substep.
    // A positive return from separation is not new heat or new wear.
    if(vn>0&&c.normalLoss>0)absorb(lab,a,b,c.normalLoss)
    else lab.numerical.contact+=c.normalLoss
    const slip=norm(sub(end,mul(c.normal,final)))
    a.sliding=Math.max(a.sliding,slip);b.sliding=Math.max(b.sliding,slip)
    if(c.slipLoss<=0){lab.numerical.contact+=c.slipLoss;continue}
    const loss=c.slipLoss
    lab.loss.slip+=loss
    heat(a,b,loss)
    if(lab.wear)for(const e of [a,b])e.surface.wear+=loss*.5*(e.material.wearRate??0)
  }
  // A smooth static-to-sliding transition and a work-dependent loss of
  // roughness, only for materials declaring those surface properties.
  for(const e of lab.bodies.values()){
    const m=e.material,s=e.surface
    if(m.slidingFriction===undefined&&!s.wear)continue
    const sliding=m.slidingFriction??m.friction
    const mu=(sliding+(m.friction-sliding)*Math.exp(-((e.sliding/(m.transitionSpeed??.02))**2)))/(1+s.wear)
    if(mu!==s.friction){
      for(const c of e.colliders)c.setFriction(mu)
      s.friction=mu
    }
  }
}
