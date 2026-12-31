import {Box3,Matrix4,Plane,Quaternion,Ray,Raycaster,Vector3} from 'three'
import {bodyState,dragAt} from './bench-coupling.mjs'
import {transfer} from './island.mjs'
import {movingHinge} from './moving-hinge.mjs'
import {convex} from './bench-shapes.mjs'

const v=(...a)=>new Vector3(...a),q=()=>new Quaternion(),mat=()=>new Matrix4()
const z=v(0,0,1),x=v(1,0,0)
const pin=(a,b=z)=>({anchor:v(...a),axis:b.clone().normalize()})
const line=(a,b)=>pin(a,v(...b).sub(v(...a)))
const along=angle=>v(Math.cos(angle),Math.sin(angle),0)
// Original model coordinates. A strap turns about the line between its
// attachments. A transverse control follows the axis of its visible stem.
// No invented travel limits: the existing meshes provide the end contacts.
const bearings={
 C049:{B5:pin([-.115,-.44,0]),B6:pin([2.589,0,-.408]),
  C2:line([-2.047,-.786,.117],[3.651,-.349,.117])},
 C065:{C2:{...pin([-.703,-.283,.238],x),guide:[-1.611,-.668],rail:[-4.47,-.703]},
  C3:pin([-1.119,.002,-.345],x),C4:pin([-1.157,-.411,0]),
  B6:{...pin([-.655,-.452,.196]),carrier:'handle'}},
 C027:{A10:pin([-2.009,.037,-.155]),C4:line([-3.576,-.556,-.004],[2.71,-.177,-.232]),
  D2:pin([.785,.156,0]),D6:pin([.524,.204,0],along(-.07))},
 B055:{B7:pin([-2.553,-.625,-.439]),C8:line([-3.08,-3.424,0],[-3.236,-3.39,0])},
 B047:{B5:pin([-.744,-.042,.218]),B6:pin([-2.206,-.185,-.258]),
  C6:pin([4.128,-.276,0]),C7:pin([-4.481,-1.436,.066]),C8:pin([2.38,-.332,0]),
  C11:pin(v(-.002,.188,0).applyAxisAngle(z,.144).add(v(-5.218,-.99,0)).toArray()),
  D2:pin([1.343,.192,0]),D4:pin([1.68,-.145,-.233]),D5:pin([-2.206,-.185,-.252]),
  D7:pin([.753,.237,0],along(-.015)),D8:pin([.538,.227,0])}
}
const pose=b=>mat().makeRotationFromQuaternion(q().copy(b.rotation())).setPosition(v().copy(b.translation()))
const visible=m=>m.visible&&(!m.parent||visible(m.parent))
function exactShape(R,c){
 // The island splitter has already welded seams and discarded degenerates.
 // A closed convex island uses the very same indexed faces. No hull is
 // generated for an opening, a concavity, or an open triangular patch.
 const {shape}=c
 return shape.type===R.ShapeType.TriMesh&&convex(shape.vertices,shape.indices)?
  new R.ConvexPolyhedron(shape.vertices,shape.indices):shape
}

// A5 and B6 have two closed intersections at their root. Their game's
// pivot is the length-weighted centre of those lines across the thickness.
// Contact-only parts use their actual interface only to report separation.
const interfaces={
 C065:{A5:null},C027:{A6:null},B055:{B8:null,C1:null,C2:null},
 D074:{B6:'trigger',E4:null},D164:{E4:null},D181:{B6:'trigger',E4:null}
}
function interfaceOf(slot,support,carrier,tolerance){
 const toLocal=carrier.matrixWorld.clone().invert(),part=new Box3(),region=new Box3()
 const ray=new Ray(),at=v(),mid=v()
 let length=0
 function triangles(slot,bounds){
  const all=[]
  for(const mesh of slot.loose){
   if(mesh.userData.nonSolid)continue
   const {attributes:{position},index}=mesh.geometry
   const frame=toLocal.clone().multiply(mesh.matrixWorld)
   const point=i=>v().fromBufferAttribute(position,index?index.getX(i):i).applyMatrix4(frame)
   for(let i=0;i<(index?.count??position.count);i+=3){
    const corners=[point(i),point(i+1),point(i+2)],box=new Box3().setFromPoints(corners)
    if(!bounds)part.union(box)
    if(!bounds||bounds.intersectsBox(box))all.push({corners,box})
   }
  }
  return all
 }
 function intersect(a,b,points){
  for(let i=0;i<3;i++){
   ray.origin.copy(a[i])
   ray.direction.subVectors(a[(i+1)%3],a[i])
   const edge=ray.direction.lengthSq()
   ray.direction.normalize()
   if(ray.intersectTriangle(...b,false,at)&&at.distanceToSquared(ray.origin)<=edge)points.push(at.clone())
  }
 }
 const subject=triangles(slot),neighbours=triangles(support,part.clone().expandByScalar(tolerance))
 for(const a of subject)for(const b of neighbours){
  if(!a.box.intersectsBox(b.box))continue
  const points=[]
  intersect(a.corners,b.corners,points)
  intersect(b.corners,a.corners,points)
  if(points.length<2)continue
  const [p,t]=points,d=p.distanceTo(t)
  region.expandByPoint(p).expandByPoint(t)
  mid.addScaledVector(p,d/2).addScaledVector(t,d/2)
  length+=d
 }
 // Flush faces can coincide without crossing, in particular the flat
 // C027 plate. Only use this fallback for contact-only inventory reports.
 if(!length&&tolerance)for(const {box} of neighbours)region.union(box.expandByScalar(tolerance).intersect(part))
 return {part,region,anchor:length?mid.divideScalar(length):part.getCenter(v()),length}
}

// Observe the narrow phase directly. Every collider pair now goes to
// the same native solver, including pairs with a positive separation.
function bearingsContact(world){
 const mounted=new Map()
 function register(parts){
  mounted.clear()
  for(const p of parts)mounted.set(p.c.handle,p)
 }
 function touches(c,key){
  let hit=false
  world.contactPairsWith(c,other=>{
   if(hit||mounted.get(other.handle)?.key!==key)return
   world.contactPair(c,other,m=>{if(m.numSolverContacts())hit=true})
  })
  return hit
 }
 return {register,touches}
}

export function passiveJoints({kit,reg,body,world,R}){
 const rows=new Map(),members=new Map(),ray=new Raycaster()
 const contacts=bearingsContact(world)
 let hand,sources,assembly,rotor
 function carrierOf(row){
  if(row.spec.carrier){
   const node=kit[row.spec.carrier]
   node.updateMatrix()
   return node.matrix
  }
  return mat()
 }
 const anchorOf=row=>row.spec.anchor.clone().applyMatrix4(carrierOf(row))
 function create(row,frame,velocity,angular){
  const pos=v(),rot=q()
  frame.decompose(pos,rot,v())
  row.b=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(...pos.toArray()).setRotation(rot))
  for(const {p,desc} of row.items)p.c=world.createCollider(desc,row.b)
  row.b.recomputeMassPropertiesFromColliders()
  row.b.setLinvel(velocity??body.velocityAtPoint(row.b.worldCom()),true)
  row.b.setAngvel(angular??body.angvel(),true)
 }
 function mount(parts,saved,skins=[]){
  sources=parts
  kit.root.updateMatrixWorld(true)
  world.propagateModifiedBodyPositionsToColliders()
  const root=kit.root.matrixWorld.clone().invert(),inv=pose(body).invert()
  const mounts={...bearings[reg.code]}
  if(kit.armAxis)mounts.B5=pin(kit.armAxis.toArray())
  if(kit.plateCatch)mounts.B14=kit.plateCatch
  for(const [key,carrier] of Object.entries(interfaces[reg.code]??{})){
   if(key==='A5'&&kit.plateAxis){mounts[key]=pin(kit.plateAxis.toArray());continue}
   // A contact can be observed without creating a rigid dependency back
   // to the spring whose end face rests on this independent body.
   const joint=reg.joints[key],observe=joint.ends[0]??reg.springs.find(k=>reg.joints[k].ends.includes(key))
   const support=reg.list.get(observe)
   const tolerance=joint.kind==='L'?world.integrationParameters.normalizedAllowedLinearError*world.lengthUnit:0
   const sample=interfaceOf(reg.list.get(key),support,kit[carrier]??kit.root,tolerance)
   const spec=mounts[key]={...sample,carrier,observe}
   if(joint.kind==='R'&&sample.length){
    spec.axis=z.clone().transformDirection(kit[carrier]?.matrix??mat())
   }
  }
  for(const [key,spec] of Object.entries(mounts)){
   const joint=reg.joints[key]
   if(!joint||!['T','R','L'].includes(joint.kind))continue
   const row={key,spec,joint,items:[],meshes:[]}
   row.anchor=anchorOf(row)
   if(spec.axis){
    joint.direction=spec.axis.clone()
    joint.anchor=row.anchor.clone()
    joint.axis=spec.axis.z===1?'z':spec.axis.y===1?'y':'x'
   }else row.home=mat().makeTranslation(...row.anchor.clone().negate().toArray()).multiply(carrierOf(row))
   rows.set(key,row)
  }
  for(const p of parts){
   let key=p.key
   while(reg.joints[key]?.kind==='F')key=reg.joints[key].ends[0]
   const row=rows.get(key)
   if(!row||p.content)continue
   const c=p.c,local=inv.clone().multiply(pose(c)),pos=v(),rot=q()
   local.decompose(pos,rot,v())
   const desc=new R.ColliderDesc(exactShape(R,c)).setTranslation(...pos.sub(row.anchor).toArray()).setRotation(rot)
    .setCollisionGroups(c.collisionGroups()).setFriction(c.friction()).setRestitution(c.restitution())
   if(p.tensor)desc.setMassProperties(c.mass(),p.tensor.center,p.tensor.principal,p.tensor.frame)
   else desc.setMass(c.mass())
   row.items.push({p,desc})
   p.passive=true
   members.set(p.key,row)
   world.removeCollider(c,true)
  }
  for(const [key,row] of members)for(const m of reg.list.get(key).meshes){
   row.meshes.push({m,original:m.matrix.clone(),home:root.clone().multiply(m.matrixWorld)})
  }
  for(const [key,row] of rows){
   if(!row.items.length){rows.delete(key);continue}
   const data=saved?.[key]
   const vector=u=>u&&[u.x,u.y,u.z].every(Number.isFinite)
   const old=Array.isArray(data?.local)&&data.local.length===16&&data.local.every(Number.isFinite)
    &&vector(data.v)&&vector(data.w)?data:null
   row.clear=old?.clear
   const frame=old?mat().fromArray(old.local):mat().makeTranslation(...row.anchor.toArray())
   create(row,pose(body).multiply(frame),old?.v,old?.w)
   if(row.spec===kit.plateCatch)plateSpring(row,false)
  }
  if(kit.wing&&parts.some(p=>p.actor?.node===kit.wing))rotor=movingHinge(kit,reg,body,world,parts,skins)
  body.recomputeMassPropertiesFromColliders()
  contacts.register(parts)
 }
 function remount(a){
  assembly=a
  for(const row of rows.values()){
   const parent=members.get(row.joint.ends[0]),enabled=row.items.some(({p})=>a.body[p.key]!==false)
   const connected=row.spec.axis&&enabled&&a.body[row.key]&&a.body[row.joint.ends[0]]&&!row.clear
   if(row.mount&&!row.mount.isValid())row.mount=null
   if(row.mount&&!connected){
    world.removeImpulseJoint(row.mount,true)
    row.mount=null
   }
   row.previous=bodyState(row.b)
   row.wasMounted=row.b.isEnabled()
   if(row.b.isEnabled()!==enabled)row.b.setEnabled(enabled)
   if(row.wasMounted&&!enabled&&row.clear){
    // Only the hidden alignment reference belongs to the old guide.
    // The separate object's geometry and dynamics remain untouched.
    for(const {m,original} of row.meshes){
     original.decompose(m.position,m.quaternion,m.scale)
     m.updateWorldMatrix(true,false)
    }
   }
   row.b.recomputeMassPropertiesFromColliders()
   if(connected&&!row.mount){
    const anchor=anchorOf(row)
    if(parent)anchor.sub(parent.anchor)
    const kind=row.joint.kind==='T'?'prismatic':'revolute'
    const joint=R.JointData[kind](anchor,v(),row.spec.axis)
    row.mount=world.createImpulseJoint(joint,parent?.b??body,row.b,true)
    // Lower and upper shoulders of the sliding button. They belong to
    // the frame, not the spring or the detachable plate.
    if(row.spec===kit.plateCatch)row.mount.setLimits(0,row.spec.travel)
   }
  }
  if(hand&&(!hand.row.b.isEnabled()||!a.body[hand.row.key]))hand=null
  rotor?.connect(a)
 }
 function plateSpring(row,load){
  const {spec,b}=row
  const axis=spec.axis.clone().applyQuaternion(body.rotation())
  const at=spec.anchor.clone().applyQuaternion(body.rotation()).add(body.translation())
  spec.lift=v().copy(b.translation()).sub(at).dot(axis)
  if(!load||!assembly?.active?.E10)return
  // The two endpoints of E10 exert equal and opposite forces. Reuse the
  // project's elastic end-support frequency, with the actual reduced mass.
  const speed=v().copy(b.velocityAtPoint(at)).sub(body.velocityAtPoint(at)).dot(axis)
  const mass=1/(b.invMass()+body.invMass()),omega=48,dt=world.timestep
  const impulse=axis.multiplyScalar(-dt*mass*(omega**2*spec.lift+2*omega*speed)/(1+omega*dt)**2)
  b.applyImpulseAtPoint(impulse,at,true)
  body.applyImpulseAtPoint(impulse.negate(),at,true)
 }
 function beyondGuide(row){
  const {guide,rail}=row.spec
  const travel=v().copy(row.b.translation()).applyMatrix4(pose(body).invert()).x-row.anchor.x
  return rail[1]+travel<guide[0]||rail[0]+travel>guide[1]
 }
 function before(){
  for(const row of rows.values())if(row.mount){
   if(row.spec===kit.plateCatch)plateSpring(row,true)
   if(row.spec.carrier)row.mount.setAnchor1(anchorOf(row))
   if(row.spec.guide&&beyondGuide(row)){
    world.removeImpulseJoint(row.mount,true)
    row.mount=null
    row.clear=true
   }
  }
  if(hand&&hand.row!==rotor)dragAt(hand.row.b,hand,world.timestep,world.gravity)
 }
 function after(){
  // Read the solved endpoint for the drawing and the next collision pass.
  const row=kit.plateCatch&&rows.get('B14')
  if(row?.mount)plateSpring(row,false)
 }
 function unseated(){
  const loose=[]
  for(const row of rows.values()){
   if(!row.b.isEnabled()||row.mount||(!row.home&&!row.clear))continue
   if(row.home){
    const frame=pose(body).multiply(carrierOf(row)).invert().multiply(pose(row.b)).multiply(row.home)
    const tolerance=world.integrationParameters.normalizedAllowedLinearError*world.lengthUnit
    if(row.spec.part.clone().applyMatrix4(frame).expandByScalar(tolerance).intersectsBox(row.spec.region))continue
   }
   if(!row.items.some(({p})=>p.c.isEnabled()&&contacts.touches(p.c,row.spec.observe??row.joint.ends[0])))loose.push(row.key)
  }
  return loose
 }
 function snapshot(){
  const saved={},inv=pose(body).invert()
  for(const {key,b} of rows.values())if(b.isEnabled()){
   saved[key]={local:inv.clone().multiply(pose(b)).toArray(),v:v().copy(b.linvel()),w:v().copy(b.angvel()),clear:rows.get(key).clear}
  }
  return saved
 }
 function sync(saved){
  const inv=pose(body).invert()
  for(const row of rows.values()){
   if(!row.b.isEnabled())continue
   const old=saved?.[row.key]
   const change=old?mat().fromArray(old.local):inv.clone().multiply(pose(row.b))
   if(row.spec.axis){
    row.joint.anchor.setFromMatrixPosition(change)
    row.joint.direction.copy(row.spec.axis).transformDirection(change)
   }
   change.multiply(mat().makeTranslation(...row.anchor.clone().negate().toArray()))
   for(const {m,home} of row.meshes){
    m.parent.updateWorldMatrix(true,false)
    mat().copy(m.parent.matrixWorld).invert().multiply(kit.root.matrixWorld).multiply(change).multiply(home)
     .decompose(m.position,m.quaternion,m.scale)
    m.updateMatrix()
   }
  }
 }
 function pointer(e,cam,canvas){
  const r=canvas.getBoundingClientRect()
  ray.setFromCamera({x:(e.clientX-r.left)*2/r.width-1,y:1-(e.clientY-r.top)*2/r.height},cam)
 }
 function begin(e,cam,canvas){
  if(hand||e.button!==0||!rows.size)return false
  pointer(e,cam,canvas)
  const hit=ray.intersectObjects([...reg.owners.keys()].filter(m=>!m.userData.nonSolid&&visible(m)),false)[0]
  const key=hit&&reg.owners.get(hit.object)
  const row=members.get(key)??(rotor&&rotor.key===key&&rotor)
  if(!row?.b.isEnabled())return false
  const arm=row===rotor?rotor.arm(hit.point):hit.point.clone().sub(row.b.translation()).applyQuaternion(q().copy(row.b.rotation()).invert())
  hand={row,id:e.pointerId,p:hit.point,arm,plane:new Plane().setFromNormalAndCoplanarPoint(cam.getWorldDirection(v()),hit.point)}
  canvas.setPointerCapture(e.pointerId)
  return true
 }
 function move(e,cam,canvas){
  if(!hand||hand.id!==e.pointerId)return false
  pointer(e,cam,canvas)
  ray.ray.intersectPlane(hand.plane,hand.p)
  return true
 }
 function end(e){
  if(!hand||e&&hand.id!==e.pointerId)return false
  hand=null
  return true
 }
 function dispose(){
  hand=null
  for(const row of rows.values()){
   for(const {m,original} of row.meshes){
    original.decompose(m.position,m.quaternion,m.scale)
    m.updateMatrix()
   }
   world.removeRigidBody(row.b)
  }
  members.clear();rows.clear()
 }
 return {mount,remount,before,after,sync,snapshot,dispose,begin,move,end,unseated,
  advance(p){rotor?.solve(p,hand?.row===rotor?hand:null)},
  receive(e){rotor?.receive(e)},
  has:key=>members.has(key),
  velocities(key,point){
   const b=members.get(key)?.b
   if(b?.isEnabled())return {linear:v().copy(b.velocityAtPoint(point)),angular:v().copy(b.angvel())}
  },
  transfer(e){
   const row=members.get(e.key)
   if(!row)return false
   if(row.wasMounted)transfer(e,row.previous)
   else{
    // Release captures the mesh-to-body transform. Use its inverse to
    // initialize the new mounted body in the incoming body's actual pose.
    const source=row.meshes.find(({m})=>m===e.slot.loose[0])
    const frame=pose(e.b).multiply(source.home.clone().multiply(e.pivot).invert())
     .multiply(mat().makeTranslation(...row.anchor.toArray()))
    world.removeRigidBody(row.b)
    create(row,frame,e.b.linvel(),e.b.angvel())
    if(row.spec.guide)row.clear=beyondGuide(row)
    for(const {p} of row.items)p.c.setEnabled(assembly.body[p.key]!==false)
    contacts.register(sources)
    remount(assembly)
   }
   return true
  },
  get active(){return !!hand||[...rows.values()].some(({b})=>b.isEnabled()&&!b.isSleeping())}
 }
}
