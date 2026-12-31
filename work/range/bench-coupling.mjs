import * as T from 'three'
import {looseShape} from './bench-shapes.mjs'
import {inertia,releaseMass} from './island.mjs'

const v=(...p)=>new T.Vector3(...p),quat=()=>new T.Quaternion()
const matrix=a=>new T.Matrix3().set(a.m11,a.m12,a.m13,a.m21,a.m22,a.m23,a.m31,a.m32,a.m33)
export function bodyState(body){
 return {body,mass:body.mass(),center:v().copy(body.worldCom()),linear:v().copy(body.linvel()),
  angular:v().copy(body.angvel()),inertia:inertia(body)}
}

// The mounted inertia is re-integrated after a split. Compute the remaining
// momentum about the new COM. Only subtract the old rigid velocity field:
// relative motion of an articulated member already exists before separation.
export function splitMomentum(old,pieces){
 const {body,mass,center,linear,angular}=old
 if(!body.mass())return
 const origin=body.worldCom(),p=linear.clone().multiplyScalar(mass)
 const l=angular.clone().applyMatrix3(old.inertia).add(center.clone().sub(origin).cross(p))
 for(const {b} of pieces){
  const at=v().copy(b.worldCom())
  const dp=angular.clone().cross(at.clone().sub(center)).add(linear).multiplyScalar(b.mass())
  p.sub(dp)
  l.sub(angular.clone().applyMatrix3(inertia(b))).sub(at.sub(origin).cross(dp))
 }
 body.applyImpulse(p.addScaledVector(body.linvel(),-body.mass()),true)
 body.applyTorqueImpulse(l.sub(v().copy(body.angvel()).applyMatrix3(inertia(body))),true)
}

// Recombine exactly the mounted mass shares in the new body's frame.  Collision
// tessellation can split a mesh into many patches and must never multiply mass.
export function releaseBody(R,world,mesh,source,material,template){
 const {mass,center,principal,frame}=releaseMass(source,mesh,template)
 const desc=R.RigidBodyDesc.dynamic().setTranslation(...mesh.position.toArray()).setRotation(mesh.quaternion)
  .setAdditionalMassProperties(mass,center,principal,frame)
  .setLinearDamping(.32).setAngularDamping(.9)
 const b=world.createRigidBody(desc)
 for(const m of mesh.children){
  if(m.userData.nonSolid)continue
  for(const d of looseShape(R,m.geometry,m.scale,m.userData.shell,true,mesh.userData.bearing)){
   d.setTranslation(...m.position.toArray()).setRotation(m.quaternion)
   d.setFriction(.72*(material?.friction??1)).setRestitution(.17*(material?.bounce??1))
   // The aggregate above carries the whole inertia, including each patch.
   world.createCollider(d.setMass(0).setCollisionGroups(0x0008ffff),b)
  }
 }
 b.recomputeMassPropertiesFromColliders()
 return b
}

// Time is measured in seconds. Gains are angular frequencies (1/s); all
// distances stay in the same world coordinate system as the colliders.
function spring(delta,speed,omega,dt){
 return delta.multiplyScalar(omega*omega).addScaledVector(speed,-2*omega)
  .multiplyScalar(dt/(1+omega*dt)**2)
}
export function dragAt(b,hand,dt,gravity){
 const point=hand.arm.clone().applyQuaternion(b.rotation()).add(b.translation())
 const arm=point.clone().sub(b.worldCom())
 const dv=spring(hand.p.clone().sub(point),v().copy(b.velocityAtPoint(point)),36,dt)
 const {x,y,z}=arm,S=new T.Matrix3().set(0,-z,y,z,0,-x,-y,x,0)
 const J=matrix(b.effectiveWorldInvInertiaSqrt())
 const D=S.clone().multiply(J).multiply(J).multiply(S).multiplyScalar(-1)
 for(const j of [0,4,8])D.elements[j]+=b.invMass()
 // Gravity accelerates the point, not a lumped mass at the cursor.
 // Use its effective mass for the complete velocity change, so an
 // off-centre grip still allows the free body to turn about the hand.
 dv.addScaledVector(gravity,-dt)
 b.applyImpulseAtPoint(dv.applyMatrix3(D.invert()),point,true)
}

// An optional alignment grip. Both position and orientation are soft goals.
// A rigid obstacle can block either one without being excluded from contact.
export function pull(e,goal,rot,dt,moving,mate){
 const {b}=e
 const delta=goal.clone().sub(b.translation())
 const speed=v().copy(b.velocityAtPoint(b.translation()))
 const turn=rot.clone().multiply(quat().copy(b.rotation()).invert()).normalize()
 const w=v().copy(b.angvel())
 if(moving){speed.sub(moving.linear);w.sub(moving.angular)}
 const angle=v(turn.x,turn.y,turn.z).multiplyScalar(2*Math.sign(turn.w||1))
 const error={position:delta.length(),angle:angle.length(),speed:speed.length(),spin:w.length()}
 if(mate){
  const edge=error.position+mate.radius*error.angle
  const drift=(error.speed+mate.radius*error.spin)*dt
  if(edge+drift<=mate.tolerance)return {...error,joined:true}
  // A radius is only an upper bound, especially for rotation about the
  // long axis. Check the oriented box if its centre is already close.
  // Every model vertex is a convex combination of these eight corners.
  if(e.size&&error.position+error.speed*dt<=mate.tolerance){
   const p=v(),now=v(),u=v(),rotation=b.rotation()
   let worst=0
   for(const x of [-.5,.5])for(const y of [-.5,.5])for(const z of [-.5,.5]){
    p.set(x,y,z).multiply(e.size)
    now.copy(p).applyQuaternion(rotation)
    const travel=u.crossVectors(w,now).add(speed).length()*dt
    const gap=p.applyQuaternion(rot).sub(now).add(delta).length()
    worst=Math.max(worst,gap+travel)
   }
   if(worst<=mate.tolerance)return {...error,joined:true}
  }
 }
 // A supporting hand can oppose gravity within a solver substep. The
 // instantaneous velocity alone then biases damping even when the mount
 // keeps returning to the same point. Dampen relative to frame travel
 // while keeping the actual velocity for the closure test above.
 if(moving?.previous){
  const prev=moving.previous
  speed.add(moving.linear).addScaledVector(goal.clone().sub(prev.p),-1/dt)
  const d=rot.clone().multiply(prev.q.clone().invert()).normalize()
  const sin=Math.hypot(d.x,d.y,d.z)
  w.add(moving.angular)
  if(sin)w.addScaledVector(v(d.x,d.y,d.z),-2*Math.atan2(sin,Math.abs(d.w))*Math.sign(d.w||1)/(sin*dt))
 }
 // A hinged load can place its mass far from the grip. Carry the inertia
 // along the constrained directions only, projecting out the free motion.
 const dv=spring(delta,speed,18,dt),dw=spring(angle,w,25,dt)
 const impulse=dv.clone().multiplyScalar(b.mass()),torque=dw.clone().applyMatrix3(inertia(b))
 if(e.docks)for(const {member,kind,edge} of e.docks.values()){
  if(!member||kind==='S')continue
  const child=member.b,r=v().copy(child.worldCom()).sub(b.worldCom())
  const mass=child.mass(),I=inertia(child)
  const p=dw.clone().cross(r).add(dv).multiplyScalar(mass)
  const l=dw.clone().applyMatrix3(I)
  if(kind==='T'){
   const axis=e.axis.clone().applyQuaternion(b.rotation())
   p.addScaledVector(axis,-p.dot(axis))
  }else if(kind==='R'){
   const axis=e.hinge.clone().applyQuaternion(b.rotation()),ia=axis.clone().applyMatrix3(I)
   const arm=v().copy(child.localCom()).sub(edge).applyQuaternion(child.rotation())
   const tangent=axis.clone().cross(arm)
   const speed=(p.dot(tangent)+l.dot(axis))/(mass*tangent.lengthSq()+axis.dot(ia))
   p.addScaledVector(tangent,-mass*speed);l.addScaledVector(ia,-speed)
  }
  impulse.add(p);torque.add(l).add(r.cross(p))
 }
 b.applyImpulse(impulse,true)
 b.applyTorqueImpulse(torque,true)
 return error
}

// Retain a joint only while its own two endpoints are present. Fixed, hinge
// and sliding mounts share the original model's frame. End stops come from
// contact surfaces, with no prescribed travel or locking by input state.
export function connectGroup(R,world,group,spec){
 const {b,axis,docks}=group
 const connect=(k,a,c,desc)=>{
  if(!group.joints.has(k))group.joints.set(k,world.createImpulseJoint(desc,a,c,true))
 }
 const active=new Set()
 for(const [key,dock] of docks){
  const member=dock.member
  if(!member)continue
  const {kind,ends}=spec[key]
  if(kind==='S'){
   for(const [i,end] of ends.entries()){
    const other=end===group.key?group:docks.get(end)?.member
    if(!other)continue
    const address=key+'/'+end
    active.add(address)
    // Locate both elastic mounts on the drawn support, measured along its
    // local guide. Neither end can transmit load if its own body is absent.
    const point=axis.clone().multiplyScalar(i?dock.half:-dock.half)
    const anchor=point.clone().add(dock.mid)
    if(other!==group)anchor.sub(docks.get(end).mid)
    const mass=1/(member.b.invMass()+other.b.invMass()),omega=48
    connect(address,other.b,member.b,R.JointData.spring(0,mass*omega**2,2*mass*omega,anchor,point))
   }
  }else if(kind==='T'||kind==='R'||kind==='F'){
   const joint=kind==='T'?R.JointData.prismatic(dock.mid,v(),axis):
    kind==='R'?R.JointData.revolute(dock.mid.clone().add(dock.edge),dock.edge,group.hinge):
    R.JointData.fixed(dock.mid,quat(),v(),quat())
   active.add(key)
   connect(key,b,member.b,joint)
   if(kind==='F')weld(group.joints.get(key))
  }
 }
 for(const [key,joint] of group.joints)if(!active.has(key)){
  world.removeImpulseJoint(joint,true)
  group.joints.delete(key)
 }
}

// Permanently fixed faces form one rigid island. Their internal reaction
// is already the fixed joint's force/torque. Solving a second bounce at
// that very same weld injects energy. This belongs to the joint alone:
// deleting it restores contact without a mask, timer or exclusion list.
function weld(joint){
 joint.setContactsEnabled(false)
}

// Preserve a supported subassembly when it leaves the bench fixture.
// Both bodies remain dynamic. The frame comes from the actual local
// bearing or, for a centred mount, the member's measured pivot.
export function linkPieces(R,world,parent,child,row,carrier){
 const a=parent.b,b=child.b,rootQ=quat().copy(carrier.rotation())
 const qa=quat().copy(a.rotation()).invert(),qb=quat().copy(b.rotation()).invert()
 const axis=row.direction?.clone()??v(row.axis==='x'?1:0,row.axis==='y'?1:0,!row.axis||row.axis==='z'?1:0)
 let first,second
 if(row.anchor&&(row.kind==='R'||row.kind==='C')){
  // A saved group can move independently of the original mount. Recover
  // each end in its own mesh frame, including the axis of its support.
  const local=e=>e.mesh.children[0].matrix.clone()
   .multiply(e.slot.loose[0].matrixWorld.clone().invert()).multiply(e.root.matrixWorld)
  const mount=local(parent)
  second=row.anchor.clone().applyMatrix4(local(child))
  // A cylinder retains the centreline of the moving member, including
  // any measured clearance when it was lifted off the bench fixture.
  first=row.kind==='C'?second.clone().applyQuaternion(b.rotation()).add(b.translation())
   .sub(a.translation()).applyQuaternion(qa):row.anchor.clone().applyMatrix4(mount)
  if(row.orientation)axis.applyQuaternion(row.orientation)
  axis.transformDirection(mount)
 }else{
  const pivot=row.anchor?row.anchor.clone().applyQuaternion(rootQ).add(carrier.translation()):v().copy(b.worldCom())
  first=pivot.clone().sub(a.translation()).applyQuaternion(qa)
  second=pivot.sub(b.translation()).applyQuaternion(qb)
  axis.applyQuaternion(rootQ).applyQuaternion(qa).normalize()
 }
 const J=R.JointData,M=R.JointAxesMask
 let desc
 switch(row.kind){
  case 'F':desc=J.fixed(first,qa,second,qb);break
  case 'R':desc=J.revolute(first,second,axis);break
  case 'T':desc=J.prismatic(first,second,axis);break
  case 'C':desc=J.generic(first,second,axis,M.LinY|M.LinZ|M.AngY|M.AngZ);break
  case 'P':desc=J.generic(first,second,axis,M.LinX|M.AngY|M.AngZ);break
  default:return
 }
 const joint=world.createImpulseJoint(desc,a,b,true)
 if(row.kind==='F')weld(joint)
 return joint
}

// A loose spring spanning two members still in one subassembly keeps both
// mounts. Place its anchors on the extreme drawn vertices, not a nominal
// body length. Loading either endpoint then applies an opposing force.
export function springEnds(R,world,ends,child){
 const b=child.b,inv=quat().copy(b.rotation()).invert()
 const direction=v().copy(ends[1].b.worldCom()).sub(ends[0].b.worldCom()).applyQuaternion(inv).normalize()
 const points=[v(),v()],span=[Infinity,-Infinity],p=v()
 for(const m of child.mesh.children){
  if(m.userData.nonSolid)continue
  const attr=m.geometry.attributes.position
  for(let i=0;i<attr.count;i++){
   p.fromBufferAttribute(attr,i).applyMatrix4(m.matrix)
   const u=p.dot(direction)
   if(u<span[0]){span[0]=u;points[0].copy(p)}
   if(u>span[1]){span[1]=u;points[1].copy(p)}
  }
 }
 return ends.map(({b:owner},i)=>{
  const at=points[i].clone().applyQuaternion(b.rotation()).add(b.translation())
   .sub(owner.translation()).applyQuaternion(quat().copy(owner.rotation()).invert())
  const m=1/(owner.invMass()+b.invMass()),omega=48
  return world.createImpulseJoint(R.JointData.spring(0,m*omega**2,2*m*omega,at,points[i]),owner,b,true)
 })
}
