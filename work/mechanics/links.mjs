import R from './native/solver.mjs'
import {anchor,rigidBody,regroup} from './islands.mjs'
import {check,vec,quat,xyzw,inv,rotate,localToWorld,sub,mul,norm,dot,identity,com,cross} from './math.mjs'

// Link bases refer to part-local frames. Rigid joints are explicit bearings,
// never substitutes for surface contact in a clearanced fit.
function poseError(qa,qb){
  const sign=qa.reduce((s,x,i)=>s+x*qb[i],0)<0?-1:1
  return 2*Math.hypot(...qa.map((x,i)=>x-sign*qb[i]))
}
function relativeFrame(q,init){
  const [x,y,z,w]=q,[a,b,c,d]=inv(init)
  return [w*a+x*d+y*c-z*b,w*b+y*d+z*a-x*c,w*c+z*d+x*b-y*a,w*d-x*a-y*b-z*c]
}
export function endpoints(lab,l){
  return [localToWorld(lab.part(l.a).body,l.pa),localToWorld(lab.part(l.b).body,l.pb)]
}
export function linkError(lab,l){
  const a=lab.part(l.a),b=lab.part(l.b)
  const [p,q]=endpoints(lab,l)
  const r=sub(p,q)
  const qa=xyzw(a.body.rotation()),qb=xyzw(b.body.rotation())
  let offset=norm(r),angle=0
  if(l.type==='fixed')angle=poseError(relativeFrame(qa,a.spec.q??identity),relativeFrame(qb,b.spec.q??identity))
  if(l.axis){
    const axis=rotate(qa,l.axis)
    angle=l.type==='slider'?poseError(qa,qb):norm(sub(axis,rotate(qb,l.axis)))
    if(l.type==='planar'&&lab.linked(l.id))offset=Math.abs(dot(r,axis))
    // A physical socket is local to the two members. Their axes alone
    // cannot seat a disconnected fastener at a remote point on the line.
    // Once mounted the axial coordinate is always free. Ideal rails in
    // the original experiments do not have a discrete insertion socket.
    if((l.type==='slider'||l.type==='cylinder')&&(!l.socket||lab.linked(l.id)))
      offset=norm(sub(r,mul(axis,dot(r,axis))))
  }
  if(l.type==='spring')offset=Math.abs(offset-l.rest)
  return {offset,angle}
}
function data(lab,l){
  const x=lab.part(l.a).body,y=lab.part(l.b).body
  const a=vec(anchor(x,l.pa)),b=vec(anchor(y,l.pb)),J=R.JointData
  const axis=l.axis?vec(l.axis):null
  switch(l.type){
    case 'fixed':
      return J.fixed(a,quat(inv(lab.part(l.a).spec.q??identity)),b,quat(inv(lab.part(l.b).spec.q??identity)))
    case 'hinge':return J.revolute(a,b,axis)
    case 'slider':return J.prismatic(a,b,axis)
    case 'ball':return J.spherical(a,b)
    case 'spring':return J.spring(l.rest,l.stiffness,l.damping,a,b)
    case 'planar':{
      // The X axis of the joint frame is the common plane normal.
      const m=R.JointAxesMask
      return J.generic(a,b,axis,m.LinX|m.AngY|m.AngZ)
    }
    case 'cylinder':{
      // In this binding the bit set is the constrained subspace, in the
      // joint frame whose X points along the declared cylinder axis.
      const m=R.JointAxesMask
      return J.generic(a,b,axis,m.LinY|m.LinZ|m.AngY|m.AngZ)
    }
  }
}
function bind(lab,l){
  const a=rigidBody(lab.part(l.a).body),b=rigidBody(lab.part(l.b).body)
  check(a!==b,'同一固接体内的重复关节 '+l.id)
  const joint=lab.world.createImpulseJoint(data(lab,l),a,b,true)
  // Frames in the design belong to members. The two rigid islands need
  // not have the same orientation as those members, even on the first step.
  if(l.axis||l.type==='fixed'){
    const x=lab.part(l.a).body.basis,y=lab.part(l.b).body.basis
    if(x||y){
      const first=R.RotationOps.intoRaw(quat(x??identity)),second=R.RotationOps.intoRaw(quat(y??identity))
      try{lab.world.impulseJoints.raw.joint_member_frames(joint.handle,first,second)}
      finally{first.free();second.free()}
    }
  }
  return joint
}
export function initGroups(lab){
  const keys=new Set()
  for(const l of lab.design.links)if(l.compound){
    connect(lab,l,true)
    keys.add(l.a);keys.add(l.b)
  }
  if(keys.size)regroup(lab,keys,bind)
  for(const l of lab.design.links)if(!l.compound)connect(lab,l,true)
}
export function connect(lab,l,initial=false){
  if(lab.linked(l.id))return
  const err=linkError(lab,l)
  // A requested fastener only engages at coincident sockets. This is an
  // assembly test, not a pose correction or lock on the moving body.
  if(!(initial&&l.type==='spring')&&(err.offset>1e-4||err.angle>.001)){
    if(initial)throw Error('初始接合面或轴不相符 '+l.id+' '+JSON.stringify(err))
    lab.changes.push({type:'misaligned',id:l.id,...err})
    return
  }
  if(l.compound){
    lab.joints.set(l.id,{compound:true})
    if(!initial){
      const loss=regroup(lab,[l.a,l.b],bind)
      if(loss>0)lab.loss.impact+=loss
      else lab.numerical.joints+=loss
    }
  }else lab.joints.set(l.id,bind(lab,l))
  if(!initial)lab.changes.push({type:'attach',id:l.id})
}
export function alterLink(lab,o){
  const l=lab.linkById.get(o.id)
  check(l,'没有此连接 '+o.id)
  if(o.type==='attach'){connect(lab,l);return}
  const joint=lab.joints.get(l.id)
  if(!joint)return
  lab.joints.delete(l.id)
  if(l.compound)lab.numerical.joints+=regroup(lab,[l.a,l.b],bind)
  else lab.world.removeImpulseJoint(joint,true)
  lab.changes.push({type:'detach',id:l.id,reason:o.reason??'手动解除'})
}
function freedoms(link){
  const t=link.type,axis=link.axis
  const dof={spring:6,ball:3,planar:3,cylinder:2,hinge:1,slider:1,fixed:0}[t]
  const axes=Array.from({length:6},(_,i)=>{
    if(t==='spring'||(t==='ball'&&i>=3))return '自由'
    if(t==='planar'){
      const c=Math.abs(axis[i%3])
      if(!c)return i<3?'自由':'约束'
      if(c>=1-1e-9)return i<3?'约束':'自由'
      return '联动'
    }
    const axial=t==='cylinder'||(t==='slider'&&i<3)||(t==='hinge'&&i>=3)
    if(!axial||!axis[i%3])return '约束'
    // One diagonal freedom projects onto several components. Count the
    // physical mode once, never infer a lock from unaligned world axes.
    return Math.abs(axis[i%3])>=1-1e-9?'自由':'联动'
  })
  return {axes,dof}
}
export function linkInfo(lab,e,contacts){
  const links=[],sources=[]
  const id=e.spec.id
  let primary=null,priority=-1
  for(const l of lab.design.links){
    if(!lab.linked(l.id)||(l.a!==id&&l.b!==id))continue
    const other=l.a===id?l.b:l.a
    links.push(l.id)
    const row={id:l.id,type:l.type,other,axis:l.axis?.slice(),source:l.source,...linkError(lab,l),...freedoms(l)}
    sources.push(row)
    // Each connection has its own frame of reference. An attached faceplate
    // must not hide the shaft's rotation relative to its upstream bearing.
    const rank=l.type==='spring'?0:(lab.part(other).spec.fixed?4:0)+(l.b===id?2:1)
    if(rank>priority){priority=rank;primary=row}
  }
  const axes=e.spec.fixed?Array(6).fill('约束'):primary?primary.axes.slice():Array(6).fill('自由')
  const supported=Array(6).fill(false)
  const invRot=inv(xyzw(e.body.rotation()))
  for(const c of contacts){
    if(!c.normalImpulse&&!c.penetration)continue
    const u=rotate(invRot,c.normal)
    const arm=c.point&&rotate(invRot,sub(c.point,com(e.body)))
    const dirs=arm?[...u,...cross(arm,u)]:u
    dirs.forEach((value,i)=>{
      if(Math.abs(value)<=1e-6)return
      supported[i]=true
      if(axes[i]==='自由')axes[i]='接触'
    })
  }
  return {links,axes,sources,supported,reference:e.spec.fixed?null:primary?.other??null,dof:e.spec.fixed?0:primary?.dof??6}
}
