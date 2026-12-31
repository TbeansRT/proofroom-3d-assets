import * as T from 'three'
import R from './native/solver.mjs'
import {add,sub,mul,dot,norm,com,cross,xyz,xyzw,inv,rotate,quat,vec,identity,zero,localToWorld,kinetic} from './math.mjs'

// An unbreakable, zero-relative-DOF assembly is one dynamic body, with
// individual local colliders. A moving bearing or a spring never fuses it.
const V=a=>new T.Vector3(...a)
const product=(a,b)=>new T.Quaternion(...a).multiply(new T.Quaternion(...b)).normalize().toArray()
const matrix=()=>new T.Matrix3()
function inertia(q,principal){
  const rotation=matrix().setFromMatrix4(new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion(...q)))
  const [x,y,z]=principal
  return rotation.clone().multiply(matrix().set(x,0,0,0,y,0,0,0,z)).multiply(rotation.transpose())
}
const symmetric=({elements:[m11,m12,m13,,m22,m23,,,m33]})=>({m11,m12,m13,m21:m12,m22,m23,m31:m13,m32:m23,m33})
export const rigidBody=b=>b.root??b
export const anchor=(b,p)=>b.root?add(b.offset,rotate(b.basis,p)):p

// Member state is sampled at its own centre. The solver owns exactly one
// pose for the compound. The local transform is never written back to it.
class Member{
  constructor(root,relative,props){
    this.root=root
    this.handle=root.handle
    this.offset=relative.p
    this.basis=relative.q
    this.props=props
  }
  translation(){return vec(localToWorld(this.root,this.offset))}
  rotation(){return quat(product(xyzw(this.root.rotation()),this.basis))}
  localCom(){return vec(this.props.c)}
  worldCom(){return vec(localToWorld(this.root,anchor(this,this.props.c)))}
  linvel(){return this.root.velocityAtPoint(this.worldCom())}
  angvel(){return this.root.angvel()}
  isFixed(){return false}
  mass(){return this.props.m}
  invMass(){return 1/this.props.m}
  principalInertia(){return vec(this.props.i)}
  principalInertiaLocalFrame(){return quat(this.props.frame)}
  effectiveAngularInertia(){
    return symmetric(inertia(product(xyzw(this.rotation()),this.props.frame),this.props.i))
  }
  effectiveWorldInvInertiaSqrt(){
    return symmetric(inertia(product(xyzw(this.rotation()),this.props.frame),this.props.i.map(x=>1/Math.sqrt(x))))
  }
  applyImpulse(f,wake){this.root.applyImpulseAtPoint(f,this.worldCom(),wake)}
  applyImpulseAtPoint(f,p,wake){this.root.applyImpulseAtPoint(f,p,wake)}
  applyTorqueImpulse(t,wake){this.root.applyTorqueImpulse(t,wake)}
  addForce(f,wake){this.root.addForceAtPoint(f,this.worldCom(),wake)}
  addTorque(t,wake){this.root.addTorque(t,wake)}
  resetForces(wake){this.root.resetForces(wake)}
  resetTorques(wake){this.root.resetTorques(wake)}
}
function sample(e){
  const b=e.body
  const props=e.props??={c:xyz(b.localCom()),m:b.mass(),i:xyz(b.principalInertia()),frame:xyzw(b.principalInertiaLocalFrame())}
  return {e,props,p:xyz(b.translation()),q:xyzw(b.rotation()),c:com(b),w:xyz(b.angvel()),v:xyz(b.linvel())}
}
// Preserve linear and angular momentum about the common centre. For a
// separation this returns v_group + omega x r at the new centre. For a
// connection the loss is the inelastic work of an actual fastener.
function combine(states){
  let m=0,c=zero,p=zero
  for(const s of states){
    const w=s.props.m
    m+=w
    c=add(c,mul(s.c,w));p=add(p,mul(s.v,w))
  }
  c=mul(c,1/m)
  const v=mul(p,1/m),I=matrix().multiplyScalar(0)
  let L=zero
  for(const s of states){
    const {i,frame,m}=s.props
    const j=inertia(product(s.q,frame),i)
    const r=sub(s.c,c),d=dot(r,r)
    L=add(L,add(V(s.w).applyMatrix3(j).toArray(),cross(r,mul(sub(s.v,v),m))))
    for(let x=0;x<3;x++)for(let y=0;y<3;y++){
      const k=x+y*3
      I.elements[k]+=j.elements[k]+m*((x===y?d:0)-r[x]*r[y])
    }
  }
  return {p:c,q:states[0].q,v,w:V(L).applyMatrix3(I.invert()).toArray()}
}
function create(lab,states){
  const solo=states.length===1
  const {p,q,v,w}=solo?states[0]:combine(states)
  // A topology change creates a new inertial frame. Initial data come
  // exclusively from the old bodies, never from the requested destination.
  const desc=R.RigidBodyDesc.dynamic().setCanSleep(false).setCcdEnabled(true)
    .setTranslation(...p).setRotation(quat(q)).setLinvel(...v).setAngvel(vec(w))
  const root=lab.world.createRigidBody(desc)
  const qi=inv(q)
  for(const {e,props,p:pos,q:rotation} of states){
    const local=solo?{p:zero,q:identity}:{p:rotate(qi,sub(pos,p)),q:product(qi,rotation)}
    e.body=solo?root:new Member(root,local,props)
    e.colliders=e.colliderDescs.map(d=>{
      d.setTranslation(...local.p).setRotation(quat(local.q))
        .setFriction(e.surface?.friction??e.material.friction)
      const c=lab.world.createCollider(d,root)
      lab.owner.set(c.handle,e.spec.id)
      return c
    })
    e.bounds=null
  }
  root.recomputeMassPropertiesFromColliders()
}
export function regroup(lab,affected,bind){
  const old=new Set([...affected].map(id=>rigidBody(lab.part(id).body)))
  const entries=[...lab.bodies.values()].filter(e=>old.has(rigidBody(e.body)))
  const states=new Map(entries.map(e=>[e.spec.id,sample(e)]))
  const groups=new Map([...states.keys()].map(id=>[id,new Set([id])]))
  const before=[...old].reduce((n,b)=>n+kinetic(b),0)
  const pending=[]
  for(const [id,j] of lab.joints){
    const l=lab.linkById.get(id)
    if(!states.has(l.a)&&!states.has(l.b))continue
    if(l.compound){
      const a=groups.get(l.a),b=groups.get(l.b)
      if(a!==b)for(const key of b){a.add(key);groups.set(key,a)}
    }else{
      lab.world.removeImpulseJoint(j,true)
      pending.push(l)
    }
  }
  for(const e of entries)for(const c of e.colliders)lab.owner.delete(c.handle)
  for(const b of old)lab.world.removeRigidBody(b)
  for(const ids of new Set(groups.values()))create(lab,[...ids].map(id=>states.get(id)))
  for(const l of pending)lab.joints.set(l.id,bind(lab,l))
  const fresh=new Set(entries.map(e=>rigidBody(e.body)))
  const after=[...fresh].reduce((n,b)=>n+kinetic(b),0)
  return before-after
}
