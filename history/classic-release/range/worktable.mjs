import * as T from 'three'
import {registerParts} from './bench-parts.mjs'
import {faces} from './faces.mjs'
import {looseShape} from './bench-shapes.mjs'

const v=(...p)=>new T.Vector3(...p),quat=()=>new T.Quaternion()
const round=x=>Math.round(x*1e5)/1e5
const visible=o=>!!o&&o.visible&&(!o.parent||visible(o.parent))
// Only a child rejoining its own loose carrier omits the parent pair.
// Filter before CCD so a very thin nested spring cannot freeze both bodies.
const freeGroup=0x0008ffff,carrierGroup=0x0010ffff,joiningGroup=0x0008ffef
// Surface-only contact tests miss a small mesh fully inside an authored
// solid. Count crossings in each direction, including the back faces.
// Empty holes and hand-drawn plates must never become assembly seams.
const cast=new T.Raycaster(),probe=new T.Mesh(undefined,new T.MeshBasicMaterial({side:T.DoubleSide}))
const rayDir=v(.392,.841,.571).normalize(),point=v()
function enclosed(mesh,o){
 const geom=mesh.geometry,src=o.geometry.attributes.position
 if(!geom.boundingBox)geom.computeBoundingBox()
 const local=mesh.matrixWorld.clone().invert().multiply(o.matrixWorld)
 probe.geometry=geom
 for(const i of [0,Math.floor(src.count*.27),Math.floor(src.count*.72)]){
  point.fromBufferAttribute(src,i).applyMatrix4(local)
  if(!geom.boundingBox.containsPoint(point))continue
  const inside=direction=>{
   cast.set(point,direction)
   const faces=cast.intersectObject(probe,false)
   let n=0,dist=-1
   for(const f of faces)if(f.distance-dist>1e-6){n++;dist=f.distance}
   return n%2
  }
  if(inside(rayDir)&&inside(rayDir.clone().negate()))return true
 }
 return false
}
function nested(a,b){
 for(const x of a)if(!x.userData.nonSolid)
  for(const y of b)if(!y.userData.nonSolid&&(enclosed(x,y)||enclosed(y,x)))return true
 return false
}

// Capture the visible geometry at the instant of release. The retained
// source follows its old pivots, serving only as a moving alignment guide.
function copyGroup(nodes,solid,root){
 const mesh=new T.Group(),inv=root.matrixWorld.clone().invert(),bounds=new T.Box3()
 for(const node of nodes){
  const copy=new T.Mesh(node.geometry,solid.get(node)??node.material)
  copy.userData.nonSolid=!!node.userData.nonSolid
  copy.castShadow=copy.receiveShadow=!copy.userData.nonSolid
  const local=inv.clone().multiply(node.matrixWorld)
  local.decompose(copy.position,copy.quaternion,copy.scale)
  if(!copy.geometry.boundingBox)copy.geometry.computeBoundingBox()
  if(!copy.userData.nonSolid)bounds.union(copy.geometry.boundingBox.clone().applyMatrix4(local))
  mesh.add(copy)
 }
 const mid=bounds.getCenter(v())
 for(const m of mesh.children)m.position.sub(mid)
 mesh.position.copy(mid).applyMatrix4(root.matrixWorld)
 mesh.quaternion.copy(root.quaternion)
 mesh.updateMatrixWorld()
 return {mesh,mid,size:bounds.getSize(v())}
}
function moments(size,mass){
 const inertia=size.clone().multiply(size)
 const {x,y,z}=inertia
 inertia.set(y+z,x+z,x+y).multiplyScalar(mass/12).max(v(.00001,.00001,.00001))
 return inertia
}
// A long piece spinning around its own axis barely moves at the rim.
// Only sweep the whole world if a real corner can outrun prediction.
const prediction=.13
function needsSweep(e,dt){
 const {b,radius,size}=e,s=v().copy(b.linvel()),w=v().copy(b.angvel())
 const limit=prediction/dt-28*dt
 if(s.length()+w.length()*radius<=limit)return false
 const inv=quat().copy(b.rotation()).invert(),r=v()
 s.applyQuaternion(inv);w.applyQuaternion(inv)
 for(const x of [-.5,.5])for(const y of [-.5,.5])for(const z of [-.5,.5]){
  r.set(x,y,z).multiply(size).crossVectors(w,r).add(s)
  if(r.lengthSq()>limit*limit)return true
 }
 return false
}
function bodyFor(R,world,model,material,mass){
 const {mesh,size}=model
 const desc=R.RigidBodyDesc.dynamic().setTranslation(...mesh.position.toArray()).setRotation(mesh.quaternion)
  .setLinearDamping(.32).setAngularDamping(.9).setSoftCcdPrediction(prediction)
  .setAdditionalMassProperties(mass,v(),moments(size,mass),quat())
 const b=world.createRigidBody(desc)
 for(const m of mesh.children){
  if(m.userData.nonSolid)continue
  const handles=m.userData.fixtures=[]
  for(const d of looseShape(R,m.geometry,m.scale)){
   d.setTranslation(...m.position.toArray()).setRotation(m.quaternion)
   d.setFriction(.72*(material?.friction??1)).setRestitution(.17*(material?.bounce??1))
   d.setMass(0).setCollisionGroups(freeGroup)
   handles.push(world.createCollider(d,b).handle)
  }
 }
 b.recomputeMassPropertiesFromColliders()
 return b
}
function targetOf(e,body){
 const q=quat().copy(body.rotation()),p=v().copy(body.translation())
 const base=e.slot.loose[0],change=base.matrixWorld.clone().multiply(e.pivot)
 // Evaluate the old local pivot in the most recent motion of this piece.
 change.premultiply(e.root.matrixWorld.clone().invert())
 const delta=quat(),origin=v()
 change.decompose(origin,delta,v())
 return {p:origin.applyQuaternion(q).add(p),q:q.multiply(delta.normalize())}
}
function inertia(b,v){
 const m=b.effectiveAngularInertia(),{x,y,z}=v
 return v.set(m.m11*x+m.m12*y+m.m13*z,m.m21*x+m.m22*y+m.m23*z,m.m31*x+m.m32*y+m.m33*z)
}
// Evaluate the point mass at the actual click, including rotation about
// the centre. An off-centre lift can tip a long piece against a neighbour.
function dragAt(b,hand,dt){
 const arm=hand.arm.clone().applyQuaternion(b.rotation())
 const point=arm.clone().add(b.translation())
 const speed=v().copy(b.velocityAtPoint(point))
 const dv=hand.p.clone().sub(point).multiplyScalar(29).clampLength(0,13)
  .sub(speed).multiplyScalar(58).add(v(0,28,0)).clampLength(0,440).multiplyScalar(dt)
 const {x,y,z}=arm
 const S=new T.Matrix3().set(0,-z,y,z,0,-x,-y,x,0)
 const I=b.effectiveWorldInvInertiaSqrt()
 const J=new T.Matrix3().set(I.m11,I.m12,I.m13,I.m21,I.m22,I.m23,I.m31,I.m32,I.m33)
 const D=S.clone().multiply(J).multiply(J).multiply(S).multiplyScalar(-1)
 for(const j of [0,4,8])D.elements[j]+=b.invMass()
 b.applyImpulseAtPoint(dv.applyMatrix3(D.invert()),point,true)
 // Steady the grip while the far end is still in its mounting faces.
 const steady=hand.entry.mating&&hand.entry.seams.size
 const damp=v().copy(b.angvel()).multiplyScalar(-dt*(steady?48:7))
 b.applyTorqueImpulse(inertia(b,damp),true)
}
function pull(b,goal,rot,dt,limit=15){
 const q=quat().copy(b.rotation()),inv=q.clone().invert()
 const delta=goal.clone().sub(b.translation()),speed=v().copy(b.linvel())
 const a=delta.clone().multiplyScalar(30).clampLength(0,limit).sub(speed).multiplyScalar(66)
 a.y+=28
 b.applyImpulse(a.clampLength(0,540).multiplyScalar(dt*b.mass()),true)
 const turn=rot.clone().multiply(inv).normalize()
 const w=v().copy(b.angvel())
 const t=v(turn.x,turn.y,turn.z).multiplyScalar(Math.sign(turn.w||1)*1350).addScaledVector(w,-48)
 b.applyTorqueImpulse(inertia(b,t).multiplyScalar(dt),true)
 return delta.length()<.032&&Math.abs(turn.w)>.9996&&speed.length()<.62&&w.length()<.52
}

export function worktable({R,world,body,kit,id,scene,cam,canvas,floor,code,parts,material,available,leave,join,changed,notify,sound}){
 const reg=registerParts(kit,id,code),{list,owners,solid,layer,pack}=reg
 const free=new Map(),ray=new T.Raycaster(),hidden=new Set(),pickables=[]
 const grid=new T.GridHelper(32,64,0x685a44,0x84755c)
 grid.position.y=floor+.002
 grid.material.opacity=.23;grid.material.transparent=true;grid.material.depthWrite=false
 scene.add(grid);grid.visible=false
 const lit=new T.Group(),guide=new T.Group()
 const accent=new T.MeshBasicMaterial({color:0xffb44b,transparent:true,opacity:.38,depthWrite:false,depthTest:false,side:T.DoubleSide})
 const ghost=new T.MeshBasicMaterial({color:0x3d927e,transparent:true,opacity:.23,depthWrite:false,depthTest:false,side:T.DoubleSide})
 scene.add(lit,guide)
 let open=false,operate=false,selected=null,grip=null,notice='',dirty=false
 const ownerOf=key=>free.get(pack)?.bundle.includes(key)?pack:key
 const off=key=>free.has(ownerOf(key))
 const members=[reg.follow,kit.basePlate,reg.support].filter(Boolean)
 const bundleOf=key=>free.get(pack)?.docks?.get(key)
 function target(e){
  const mate=bundleOf(e.key)
  if(!mate)return targetOf(e,body)
  const {b}=free.get(pack),q=quat().copy(b.rotation())
  return {p:mate.mid.clone().applyQuaternion(q).add(b.translation()),q}
 }
 const status=key=>{
  if(off(key))return key!==ownerOf(key)?'随匣取下':free.get(key).caught?'已松开':'已取下'
  const slot=list.get(key)
  if(!slot)return ''
  return available(slot)?'在位':kit.inside.layout.items[slot.index]?.hidden?'已隐藏':'已离位'
 }
 const uncovered=()=>off(layer[4])||off(layer[1])
 kit.benchOff=o=>off(owners.get(o))||reg.patch.has(o)&&off(layer[4])
 const controls=[reg.keys.handle,pack,layer[5],reg.keys.cover,reg.keys.release,id===2?reg.keys.clip:null]
 kit.benchMissing=i=>off(i>=8?layer[0]:controls[i])
 const assembly=()=>reg.assembly(off)
 function unclothe(){
  for(const o of hidden)o.visible=true
  hidden.clear()
 }
 function mask(){
  const {root,cutaway,visible}=kit.inside
  const bare=!visible&&uncovered()
  root.visible=visible||bare
  for(const o of owners.keys())if(o.visible&&(kit.benchOff(o)||bare&&reg.guides.has(o))){
   hidden.add(o);o.visible=false
  }
  if((off(pack)||bare)&&cutaway.visible){hidden.add(cutaway);cutaway.visible=false}
 }
 function refresh(){
  lit.clear();guide.clear()
  pickables.length=0
  if(!open)return
  for(const [o,key] of owners)if(!off(key)&&!o.userData.nonSolid)pickables.push(o)
  for(const e of free.values())pickables.push(...e.mesh.children.filter(m=>!m.userData.nonSolid))
  const slot=list.get(selected)
  if(!slot||operate)return
  const item=free.get(ownerOf(selected))
  if(!item&&!available(slot))return
  const overlay=(parent,nodes,mat)=>{
   for(const src of nodes){
    const m=new T.Mesh(src.geometry,mat)
    m.matrixAutoUpdate=false;m.frustumCulled=false;m.renderOrder=15
    m.userData.link=src
    parent.add(m)
   }
  }
  const mate=bundleOf(selected)
  overlay(lit,!item?slot.loose:item.key!==selected?mate.nodes:item.mesh.children.filter(o=>o.visible),accent)
  if(item?.key===selected)overlay(guide,mate?.nodes??slot.loose,ghost)
 }
 function select(key,msg=''){
  if(key&&!list.has(key))return
  const e=free.get(key)
  if(e?.caught)e.blocker=blocked(e)??e.blocker
  selected=key;notice=msg;refresh();notify()
 }

 // Intersections authored into a compound are not impacts. While lifting out
 // of that joint, exempt only its original contacting mounted components.
 // Table, drawn plates and every other loose body remain in the solver.
 const ignore=new Map()
 const hooks={
  filterContactPair(c,d,a,b){
   return ignore.get(a)?.has(d)||ignore.get(b)?.has(c)?null:R.SolverFlags.COMPUTE_IMPULSE
  },
  filterIntersectionPair(){return true}
 }
 function category(e,group){
  for(let i=0;i<e.b.numColliders();i++)e.b.collider(i).setCollisionGroups(group)
 }
 function mating(e,on){
  if(e.mating===on)return
  if(members.includes(e.key))category(e,on?joiningGroup:freeGroup)
  if(e.seams.size){
   if(on)startSeams(e)
   else ignore.delete(e.b.handle)
   for(let i=0;i<e.b.numColliders();i++)e.b.collider(i).setActiveHooks(on?R.ActiveHooks.FILTER_CONTACT_PAIRS:0)
  }
  e.mating=on
 }
 // One end of a long part may still cross its mounting faces after the
 // centre has moved away. Re-enable each original pair as it separates.
 function startSeams(e){ignore.set(e.b.handle,new Set(e.seams))}
 function clearSeams(e){
  const {b}=e,pending=ignore.get(b.handle)
  if(pending)for(const h of pending){
   const c=world.getCollider(h)
   let touching=false
   if(c?.isEnabled())for(let i=b.numColliders()-1;i>=0;i--){
    const part=b.collider(i)
    if(part.isEnabled()&&part.contactCollider(c,.002)){touching=true;break}
   }
   if(!touching)pending.delete(h)
  }
  if(!pending?.size)mating(e,false)
 }
 function blocked(e){
  const hits=new Map(),mounted=new Map(parts().map(c=>[c.c.handle,c.key]))
  for(let i=0;i<e.b.numColliders();i++){
   const c=e.b.collider(i)
   world.contactPairsWith(c,d=>world.contactPair(c,d,m=>{
    if(!m.numSolverContacts()||d.parent()?.isFixed())return
    const key=mounted.get(d.handle)??[...free.values()].find(o=>o.b.handle===d.parent()?.handle)?.key
    if(key)hits.set(key,(hits.get(key)||0)+m.numSolverContacts())
   }))
  }
  return [...hits].sort((a,b)=>b[1]-a[1])[0]?.[0]
 }
 function obstructed(e,lifting=false){
  e.blocker=blocked(e)??e.hit
  e.caught=lifting
  if(selected===e.key)notice=e.blocker?'碰到 '+list.get(e.blocker).name+'，可先移开它或换个方向拖动。':
   lifting?'已松开，尚未脱离。可以换个方向拖出，或移开相邻件。':'未能对位，可拖动靠近绿色轮廓后重试。'
  notify()
 }
 // Magazine children use the measured frame of the loose parent. Their
 // colliders travel with it until the player lifts a specific member.
 const massOf=key=>Math.max(parts(key).reduce((s,p)=>s+p.c.mass(),0),.004*(material(list.get(key))?.weight??1))
 function bundleState(e){
  for(const [key,dock] of e.docks)for(const node of dock.nodes){
   node.visible=e.bundle.includes(key)
   for(const h of node.userData.fixtures??[])world.getCollider(h).setEnabled(node.visible)
  }
  const mass=[pack,...e.bundle].reduce((sum,k)=>sum+massOf(k),0)
  e.b.setAdditionalMassProperties(mass,v(),moments(e.size,mass),quat(),true)
  e.b.recomputeMassPropertiesFromColliders()
 }
 function one(key,saved){
  const slot=list.get(key),parent=free.get(pack),dock=bundleOf(key)
  if(!slot||free.has(key)||!dock&&!available(slot,saved))return
  kit.root.updateMatrixWorld(true)
  const children=key===pack?members:[]
  const bundle=children.filter(k=>!free.has(k)&&(!saved?.bundle||saved.bundle.includes(k)))
  const nodes=[...slot.loose,...children.flatMap(k=>list.get(k).loose)]
  if(key===pack)for(const round of kit.inside.rounds){
   if(round.visible)round.traverse(m=>{if(m.isMesh)nodes.push(m)})
  }
  const model=dock?copyGroup(dock.nodes,solid,parent.mesh):copyGroup(nodes,solid,kit.root)
  const {mesh,mid,size}=model
  const pivotAt=(o,p)=>o.matrixWorld.clone().invert().multiply(kit.root.matrixWorld)
   .multiply(new T.Matrix4().makeTranslation(...p.toArray()))
  const pivot=dock?.pivot??pivotAt(slot.loose[0],mid)
  const b=bodyFor(R,world,model,material(slot),massOf(key))
  const e={key,slot,b,mesh,size,pivot,checks:0,root:kit.root,bundle,radius:size.length()/2,seams:new Set(),mating:false}
  if(children.length){
   const ghosts=new Map(kit.inside.entries.map(o=>[o.m,o.ghost]))
   e.shell=mesh.children.slice(0,slot.loose.length).map((m,i)=>({m,solid:m.material,ghost:ghosts.get(nodes[i])??m.material}))
   category(e,carrierGroup)
   e.docks=new Map()
   for(const k of children){
    const subset=mesh.children.filter((m,i)=>owners.get(nodes[i])===k)
    const at=copyGroup(subset,solid,mesh).mid
    e.docks.set(k,{nodes:subset,mid:at,pivot:pivotAt(list.get(k).loose[0],at.clone().add(mid))})
   }
   bundleState(e)
  }
  if(dock){
   parent.bundle=parent.bundle.filter(k=>k!==key)
   bundleState(parent)
  }
  for(const m of mesh.children)m.userData.owner=key
  free.set(key,e)
  scene.add(mesh)
  e.stock=leave(e,saved)
  if(key===pack&&reg.code!=='C027'){
   e.kind='mag';mesh.userData.stock=e.stock;mesh.userData.wear=e.wear
   e.handLocal=kit.mag.matrixWorld.clone().invert().multiply(mesh.matrixWorld)
  }
  // The set is computed in the assembled pose once, not per simulation tick.
  const seams=new Set(),mounted=!dock&&slot.index<7?parts():[]
  for(const {c,key:other,index} of mounted){
   if(other===key||index>=7||other&&seams.has(other))continue
   for(let i=0;i<b.numColliders();i++){
    if(b.collider(i).isEnabled()&&b.collider(i).contactCollider(c,.012)){
     if(other)seams.add(other)
     else e.seams.add(c.handle)
     break
    }
   }
  }
  if(mounted.length)for(const [other,item] of list){
   if(other===key||item.index>=7||seams.has(other))continue
   if(nested(slot.loose,item.loose))seams.add(other)
  }
  for(const p of mounted)if(seams.has(p.key))e.seams.add(p.c.handle)
  const view=v(0,0,1).applyQuaternion(cam.quaternion).applyQuaternion(kit.root.quaternion.clone().invert())
  // Use the exposed side of the part, keeping the lift in a principal plane.
  // The same path is approached in reverse by the optional alignment tool.
  const toward=v(0,0,Math.sign(Math.abs(mid.z)>.065?mid.z:view.z)||1)
  if(key===pack&&reg.code!=='C027')toward.set(0,-1,0).applyQuaternion(kit.socket.quaternion)
  else if(Math.abs(mid.z)<.185&&size.z<Math.max(size.x,size.y)*1.35){
   if(size.x>.25&&Math.abs(mid.y)<.75&&Math.max(size.z,size.y)<.81&&size.x>3.9*Math.max(size.z,size.y))
    toward.set(Math.sign(mid.x)||1,0,0)
   else if(Math.abs(mid.y)>.18&&size.y<1.35&&size.x<3.2)
    toward.set(0,Math.sign(mid.y),0)
  }
  if(dock)toward.copy(v(0,1,0).applyQuaternion(quat().copy(parent.b.rotation()).invert()))
  e.approach=saved?.axis?v(...saved.axis).normalize():toward
  if(saved){
   b.setTranslation(v(...saved.p),true);b.setRotation(quat().fromArray(saved.q).normalize(),true)
   if(saved.v)b.setLinvel(v(...saved.v),true)
   if(saved.w)b.setAngvel(v(...saved.w),true)
   if(saved.joint){mating(e,true);e.caught=!!e.seams.size}
  }else{
   mating(e,true)
   const source=dock?parent.b:body
   b.setLinvel(source.velocityAtPoint(mesh.position),true)
   b.setAngvel(source.angvel(),true)
  }
  return e
 }
 function taken(){
  dirty=true;refresh();changed(assembly());notify()
 }
 // Plan the approach using the item's actual span and the available
 // headroom. The table stays solid during pickup and reassembly.
 function clearance(e,origin,axis){
  // A loose carrier has its own local frame at table height.
  if(bundleOf(e.key))return 1.6
  if(e.kind!=='mag'){
   if(Math.abs(axis.x)>.92)return Math.max(1.6,5.45+e.size.x*.5-origin.x*Math.sign(axis.x))
   if(axis.y>.85)return Math.max(1.6,1.06+e.size.y*.5-origin.y)
   if(axis.y<-.85)return Math.max(.02,Math.min(origin.y-floor-e.size.y*.5-.1,Math.max(1.6,origin.y+.56+e.size.y*.5-Math.max(-3.71,floor*.64))))
   return 1.6
  }
  const travel=Math.max(e.size.y,e.size.z)+.13
  return axis.y<-.25?Math.max(0,Math.min(travel,(origin.y-floor-e.size.y/2-.065)/-axis.y)):travel
 }
 // Test the optional lift against the live scene. A free line for the
 // current shape can change as the player moves neighbouring pieces.
 function direction(e,home){
  const preferred=e.approach.clone().applyQuaternion(home.q)
  if(e.docks||e.slot.index>=7)return preferred
  const {positions,indices}=faces(e.mesh)
  const shape=new R.TriMesh(positions,indices)
  const own=new Set(parts(e.key).map(p=>p.c.handle))
  const cast=axis=>world.castShape(home.p,home.q,axis,shape,.001,clearance(e,home.p,axis),true,
   undefined,freeGroup,undefined,e.b,c=>!own.has(c.handle)&&!e.seams.has(c.handle))
  const axes=[preferred,...[v(0,0,1),v(0,0,-1),v(0,1),v(0,-1),v(1),v(-1)]
   .map(a=>a.applyQuaternion(home.q)).filter(a=>a.dot(preferred)<.995)]
  const hits=new Set()
  for(const a of axes){
   const hit=cast(a)
   if(!hit)return a
   hits.add(hit.collider.handle)
  }
  // Only closed, authored groups can surround a separate inner mesh on all
  // six sides. They share a game seam for a guided lift, never free motion.
  const wasMating=e.mating
  const keys=new Set(parts().filter(p=>hits.has(p.c.handle)&&p.key&&p.index<7).map(p=>p.key))
  for(const key of keys){
   const cover=parts(key).filter(p=>p.c.isEnabled()&&!p.content)
   if(!axes.every(a=>cover.some(({c})=>c.castShape(v(),shape,home.p,home.q,a,.001,clearance(e,home.p,a),true))))continue
   if(e.mating)mating(e,false)
   for(const p of cover)e.seams.add(p.c.handle)
   e.enclosed=true
  }
  if(e.enclosed){
   if(wasMating)mating(e,true)
   return axes.find(a=>!cast(a))??preferred
  }
  return preferred
 }
 function remove(key=selected,manual=false){
  if(!key||free.has(key))return
  const e=one(key)
  if(!e){select(key,'这个部件已离开装配位');return}
  if(!manual){
   const out=bundleOf(key)?v(0,1):direction(e,{p:e.mesh.position,q:e.mesh.quaternion})
   e.approach.copy(out).applyQuaternion(e.mesh.quaternion.clone().invert())
   const distance=clearance(e,e.mesh.position,out)
   e.lift={p:e.mesh.position.clone().addScaledVector(out,distance),q:e.mesh.quaternion.clone(),time:0,span:distance}
  }
  selected=key;notice=e.enclosed?'组合件已松开，正在辅助分离。':'';taken()
  return e
 }
 function passMagazine(pickup=false){
  const e=free.get(pack)
  if(!e)return
  if(pickup)release(e)
  else{
   mating(e,false);category(e,freeGroup);free.delete(pack)
   for(const {m,solid} of e.shell){m.material=solid;m.castShadow=true}
   e.permanent=true;e.lift=e.returning=null
  }
  taken()
  return e
 }
 function release(e){
  ignore.delete(e.b.handle)
  world.removeRigidBody(e.b)
  scene.remove(e.mesh)
  free.delete(e.key)
 }
 function seat(e){
  if(!join(e)){
   e.returning=null
   notice=off(layer[1])?'承接件已取下，装配位悬空。':'装配位已有另一件。'
   notify();return
  }
  const parent=free.get(pack)
  if(bundleOf(e.key)){
   parent.bundle.push(e.key)
   bundleState(parent)
  }
  release(e)
  notice='已装回'+e.slot.name;sound('tap');taken()
 }
 function fit(key=selected){
  const e=free.get(ownerOf(key))
  if(!e)return
  e.lift=null
  const home=target(e),onTray=!!bundleOf(e.key)
  const forward=e.mating?null:onTray?v(0,1,0):direction(e,home)
  // An upper part needs to clear the side on the way back up. A diagonal
  // from a point on the floor can otherwise run through the whole assembly.
  const from=v().copy(e.b.translation())
  const side=!onTray&&forward&&e.kind!=='mag'&&(Math.abs(forward.y)>.85||Math.abs(forward.x)>.92)?Math.sign(from.z-home.p.z||1)*1.62:0
  const distance=forward?clearance(e,home.p,forward):0
  // Clear neighbouring pieces on the bench before travelling sideways.
  let high=floor
  if(forward&&from.y<floor+e.radius+.45){
   for(const obj of free.values()){
    if(obj===e)continue
    const {x,y,z}=obj.b.translation()
    const dx=home.p.x-from.x,dz=home.p.z-from.z
    const t=Math.max(0,Math.min(1,((x-from.x)*dx+(z-from.z)*dz)/(dx*dx+dz*dz||1)))
    if(Math.hypot(x-from.x-t*dx,z-from.z-t*dz)>e.radius+obj.radius+.2)continue
    const box=new T.Box3().setFromObject(obj.mesh)
    high=Math.max(high,box.max.y+.2)
   }
  }
  high+=e.size.y*.5
  const lift=free.size>1&&from.y<high-.16&&forward?from.setY(high):null
  e.blocker=e.hit=null;e.caught=false
  e.returning=e.returning?null:{time:0,forward,side,distance,lift}
  if(e.mating&&e.returning&&e.seams.size)startSeams(e)
  notice=e.returning?'正在对位，拖动可打断':'已松手'

  notify()
 }
 function rotate(){
  const e=free.get(ownerOf(selected))
  if(!e)return
  e.returning=e.lift=null
  const axis=v(.54,.18,1).applyQuaternion(cam.quaternion)
  e.b.applyTorqueImpulse(inertia(e.b,axis).multiplyScalar(7),true)
  e.b.applyImpulse(v(0,3.2*e.b.mass(),0),true)
  dirty=true
 }
 function before(){
  for(const e of free.values()){
   const {b}=e,holding=grip?.entry===e
   if(b.isSleeping()&&!e.returning&&!e.lift&&!holding)continue
   const home=e.mating||e.returning||e.caught?target(e):null
   if(home){
    const d=home.p.distanceTo(b.translation())
    const away=d>Math.min(1.42,.52+e.radius)
    if(e.mating&&!e.returning&&!e.lift&&away)clearSeams(e)
    if(e.caught&&!e.mating&&away){
     e.caught=false;e.blocker=null
     if(e.key===selected)notice=''
     notify()
    }
    if(e.returning){
     const back=e.returning
     const reach=bundleOf(e.key)?e.radius+free.get(pack).radius+.12:back.distance+.16
     if(!back.lift&&(!back.forward||!back.side&&d<reach&&(e.docks||bundleOf(e.key)||Math.abs(back.forward.y)>.85)))mating(e,true)
    }
   }
   if(holding){
    dragAt(b,grip,world.timestep)
   }else if(e.lift){
    const ok=pull(b,e.lift.p,e.lift.q,world.timestep)
    if(ok||(e.lift.time+=world.timestep)>.46+e.lift.span/15){
     if(ok&&!e.lift.clear&&(e.approach.y>.9||Math.abs(e.lift.p.x)>5.4)){
      const away=v(0,0,1.62*Math.sign(v(0,0,1).applyQuaternion(cam.quaternion).z||1))
      e.lift={p:e.lift.p.clone().add(away),q:e.lift.q,time:0,clear:true,span:1.62}
     }else if(ok&&e.lift.clear&&Math.abs(e.lift.p.x)>5.4){
      const p=e.lift.p.clone();p.x=Math.sign(p.x)*3.7
      e.lift={p,q:e.lift.q,time:0,clear:true,span:p.distanceTo(e.lift.p)}
     }else{
      e.lift=null
      if(!ok)obstructed(e,true)
      else if(e.enclosed&&e.key===selected){notice='';notify()}
     }
    }
   }else if(e.returning){
    // A loose carrier can keep settling after the alignment begins.
    // Use the current rigid body pose, independent of render cadence.
    const back=e.returning
    const dock=bundleOf(e.key)
    if(!back.brace&&dock&&!back.lift&&!back.forward&&home.p.y<floor+e.radius+.02){
     const parent=free.get(pack),p=v().copy(parent.b.translation())
     const frame=new T.Matrix4().compose(p,home.q,v(1,1,1))
     let low=Infinity
     for(const m of dock.nodes){
      if(m.userData.nonSolid)continue
      const a=frame.clone().multiply(m.matrix).elements
      const attr=m.geometry.attributes.position
      for(let i=0;i<attr.count;i++)low=Math.min(low,a[1]*attr.getX(i)+a[5]*attr.getY(i)+a[9]*attr.getZ(i)+a[13])
     }
     if(low<floor+.005)back.brace={parent,p:p.add(v(0,floor-low+.08,0)),q:home.q.clone()}
    }
    const {forward,brace,lift}=back
    if(brace&&free.get(pack)===brace.parent&&!brace.parent.returning&&grip?.entry!==brace.parent){
     pull(brace.parent.b,brace.p,brace.q,world.timestep)
    }
    if(lift){
     home.p.copy(lift)
     if(home.p.distanceTo(b.translation())<.12)e.returning.lift=null
    }else if(forward){
     home.p.addScaledVector(forward,back.distance)
     home.p.z+=back.side
     home.p.y=Math.max(floor+.17,home.p.y)
     if(home.p.distanceTo(b.translation())<(!back.side&&Math.abs(forward.x)>.92?.02:.1)){
      if(back.side)back.side=0
      else back.forward=null
     }
    }
    const ok=pull(b,home.p,home.q,world.timestep,forward?14:7)
    if(ok&&!forward)seat(e)
    else{
     back.time+=world.timestep
     if(!back.prior||back.prior.distanceTo(b.translation())>.022){
      back.prior=v().copy(b.translation());back.pause=0
     }else back.pause+=world.timestep
     if(back.time>3.25+back.distance/14||back.pause>.28){
      e.returning=null;obstructed(e)
     }
    }
   }
   if(free.has(e.key)){
    if((e.lift?.time>.22||e.returning?.pause>.1)&&!(++e.checks%12))e.hit=blocked(e)??e.hit
    const sweep=!e.mating&&needsSweep(e,world.timestep)
    if(sweep!==b.isCcdEnabled())b.enableCcd(sweep)
   }
  }
 }
 function sync(frame){
  mask()
  grid.visible=open
  for(const e of free.values()){
   if(e.shell&&e.cutaway!==kit.inside.visible){
    e.cutaway=kit.inside.visible
    for(const {m,solid,ghost} of e.shell){m.material=e.cutaway?ghost:solid;m.castShadow=!e.cutaway}
   }
   const pose=frame?.[e.key]
   e.mesh.position.copy(pose?.[0]??e.b.translation())
   e.mesh.quaternion.copy(pose?.[1]??e.b.rotation())
   e.mesh.updateMatrixWorld(true)
  }
  if(!open)return
  kit.root.updateMatrixWorld(true)
  for(const layer of [lit,guide])for(const m of layer.children){
   m.matrix.copy(m.userData.link.matrixWorld)
   m.matrixWorldNeedsUpdate=true
  }
 }
 function end(){
  if(!grip)return
  const held=grip.entry
  grip=null
  if(held){
   dirty=true;notice=''
   if(held.mating&&held.seams.size){obstructed(held,true);return}
  }
  notify()
 }
 function pointer(e){
  if(!open||operate||e.target!==canvas)return
  const rect=canvas.getBoundingClientRect()
  if(e.type==='pointerdown'){
   if(grip||e.button!==0)return
   const x=(e.clientX-rect.left)/rect.width*2-1,y=1-(e.clientY-rect.top)/rect.height*2
   ray.setFromCamera({x,y},cam)
   const hits=ray.intersectObjects(pickables.filter(visible),false)
   const hit=kit.inside.visible?(hits.find(h=>h.object.material.opacity>.4)??hits[0]):hits[0]
   if(!hit)return
   let key=hit.object.userData.owner??owners.get(hit.object)
   if(key===pack&&bundleOf(selected)?.nodes.includes(hit.object))key=selected
   select(key)
   grip={key,id:e.pointerId,x:e.clientX,y:e.clientY,point:hit.point.clone()}
   canvas.setPointerCapture(e.pointerId)
  }else if(!grip||grip.id!==e.pointerId)return
  else if(e.type==='pointermove'){
   const dx=e.clientX-grip.x,dy=grip.y-e.clientY
   if(!grip.entry&&Math.hypot(dx,dy)>(e.pointerType==='touch'?6:3)){
    const held=free.get(grip.key)??remove(grip.key,true)
    if(held){
     grip.entry=held;held.returning=held.lift=null
     grip.at=grip.point.clone()
     grip.arm=grip.point.clone().sub(held.b.translation()).applyQuaternion(quat().copy(held.b.rotation()).invert())
     held.blocker=held.hit=null;held.caught=held.mating&&!!held.seams.size
     if(held.mating){
      const out=v(0,0,1).applyQuaternion(cam.quaternion)
      held.approach=out.clone().applyQuaternion(kit.root.quaternion.clone().invert())
      grip.at.addScaledVector(out,1.18)
     }
     notice='松手后自由落下';notify()
    }
   }
   if(grip.entry)grip.p=v(dx,dy,0).multiplyScalar(2*cam.right/rect.width).applyQuaternion(cam.quaternion).add(grip.at)
  }else end()
  e.preventDefault();e.stopImmediatePropagation()
 }
 function snapshot(){
  return Array.from(free.values(),e=>{
   const {key,b,stock}=e
   const s={key,p:v().copy(b.translation()).toArray().map(round),q:quat().copy(b.rotation()).toArray().map(round)}
   if(!b.isSleeping()){
    s.v=v().copy(b.linvel()).toArray().map(round)
    s.w=v().copy(b.angvel()).toArray().map(round)
   }
   if(e.mating)s.joint=true
   s.axis=e.approach.toArray().map(round)
   if(e.slot.uid)s.uid=e.slot.uid
   else if(e.slot.outline)s.outline=e.slot.outline
   if(key===pack){s.stock=stock;s.bundle=e.bundle}
   return s
  })
 }
 function restore(saved){
  if(!Array.isArray(saved))return
  const valid=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(x=>Number.isFinite(x)&&Math.abs(x)<1e4)
  for(const s of saved.slice(0,list.size)){
   if(!s||s.bundle&&!Array.isArray(s.bundle)||!valid(s.p,3)||!valid(s.q,4)||Math.hypot(...s.q)<.9)continue
   if(s.v&&!valid(s.v,3)||s.w&&!valid(s.w,3)||s.axis&&!valid(s.axis,3))continue
   const field=s.uid?'uid':'outline'
   const key=s[field]&&s[field]!==list.get(s.key)?.[field]?[...list.values()].find(o=>o[field]===s[field]&&!off(o.key))?.key:s.key
   if(list.has(key)&&!off(key))one(key,s)
  }
  if(free.size){
   refresh();changed(assembly())
   // before() queries the restored faces before Rapier's first step.
   world.propagateModifiedBodyPositionsToColliders()
  }
 }
 function focus(){
  const slot=list.get(selected)
  if(!slot)return
  const e=free.get(ownerOf(selected))
  if(e)return new T.Box3().setFromObject(e.mesh)
  kit.root.updateMatrixWorld(true)
  const box=new T.Box3()
  for(const o of slot.loose)box.expandByObject(o,true)
  return box
 }
 function state(){
  const mounted=new Set(parts().filter(p=>p.c.isEnabled()).map(p=>p.key))
  return {code:reg.code,open,operate,selected,notice,drag:grip?.entry?.key,keys:[...list.keys()],assembly:assembly(),
   mounted:[...mounted],
   parts:[...free.values()].map(e=>{
    const {b,key,stock}=e
    const here=v().copy(b.translation()),point=here.clone().project(cam)
    let contacts=0,table=false,other=false
    for(let i=0;i<b.numColliders();i++){
     const c=b.collider(i)
     world.contactPairsWith(c,d=>world.contactPair(c,d,m=>{
      if(!m.numSolverContacts())return
      contacts+=m.numSolverContacts()
      table||=d.parent()?.isFixed()
      other||=d.parent()?.handle!==body.handle&&!d.parent()?.isFixed()
     }))
    }
    return {key,stock,contacts,table,other,p:here.toArray(),q:quat().copy(b.rotation()).toArray(),screen:point.toArray(),
     blocker:e.blocker,mass:b.mass(),colliders:b.numColliders(),rest:b.isSleeping(),returning:!!e.returning,mating:e.mating,
     source:parts(key).filter(x=>x.c.isEnabled()).length}
   })}
 }
 function dispose(){
  unclothe()
  for(const e of free.values())scene.remove(e.mesh)
  scene.remove(grid,lit,guide)
  grid.geometry.dispose();grid.material.dispose();accent.dispose();ghost.dispose()
  delete kit.benchOff;delete kit.benchMissing
 }
 function live(){
  for(const e of free.values())if(e.returning||e.lift||!e.b.isSleeping())return true
  return !!grip
 }
 return {list,layer,reg,passMagazine,unclothe,sync,select,off,status,ownerOf,assembly,remove,fit,rotate,focus,free,mask,dispose,restore,snapshot,state,refresh,pointer,end,before,
  get selected(){return selected},get notice(){return notice},get hooks(){return ignore.size?hooks:undefined},
  get dirty(){return dirty},saved(){dirty=false},
  get open(){return open},set open(v){end();open=v;operate=false;refresh()},
  get operate(){return operate},set operate(v){end();operate=v;refresh();notify()},
  get active(){return live()},get grabbed(){return !!grip},
  record(){return free.size?Object.fromEntries([...free].map(([k,e])=>[k,[e.b.translation(),e.b.rotation()]])):null}
 }
}
