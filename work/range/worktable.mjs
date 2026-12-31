import * as T from 'three'
import {registerParts} from './bench-parts.mjs'
import {handSweep} from './bench-sweep.mjs'
import {faces} from './faces.mjs'
import {inertia} from './island.mjs'
import {bodyState,splitMomentum,releaseBody,dragAt,pull,connectGroup,linkPieces,springEnds} from './bench-coupling.mjs'

const v=(...p)=>new T.Vector3(...p),quat=()=>new T.Quaternion()
const valid=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(x=>Number.isFinite(x)&&Math.abs(x)<1e4)
export const savedPose=s=>s&&valid(s.p,3)&&valid(s.q,4)&&Math.hypot(...s.q)>.9&&(!s.v||valid(s.v,3))&&(!s.w||valid(s.w,3))
function poseOf({b,mesh}){
 // A moving piece may have turned before release. copyGroup bakes that
 // rotation into its children. Persist the first mesh frame for rebasing.
 const ref=mesh.children[0]
 return {frame:[...ref.position.toArray(),...ref.quaternion.toArray()],
  p:v().copy(b.translation()).toArray(),q:quat().copy(b.rotation()).toArray(),
  v:v().copy(b.linvel()).toArray(),w:v().copy(b.angvel()).toArray()}
}
const visible=o=>!!o&&o.visible&&(!o.parent||visible(o.parent))
const freeGroup=0x0008ffff
// Capture the visible geometry at the instant of release. The retained
// source follows its old pivots, serving only as a moving alignment guide.
function copyGroup(nodes,solid,root,inv=root.matrixWorld.clone().invert()){
 const mesh=new T.Group(),bounds=new T.Box3()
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
// A long piece spinning around its own axis barely moves at the rim.
// Only sweep the whole world if a real corner can outrun prediction.
export function needsSweep(e,dt,gravity,prediction=e.b.softCcdPrediction()){
 const {b,radius,size}=e,s=v().copy(b.linvel()),w=v().copy(b.angvel())
 const limit=prediction/dt-gravity*dt
 const center=size?b.localCom():null
 const lever=center?radius+Math.hypot(center.x,center.y,center.z):radius
 if(s.length()+w.length()*lever<=limit)return false
 if(!size)return true
 const inv=quat().copy(b.rotation()).invert(),r=v()
 s.applyQuaternion(inv);w.applyQuaternion(inv)
 for(const x of [-.5,.5])for(const y of [-.5,.5])for(const z of [-.5,.5]){
  r.set(x,y,z).multiply(size).sub(center).crossVectors(w,r).add(s)
  if(r.lengthSq()>limit*limit)return true
 }
 return false
}
// The end of an open guide is the end of its actual drawn surface. Measure
// in the local guide frame once; there is no motor or imposed travel limit.
function span(mesh,axis){
 let lo=Infinity,hi=-Infinity
 const p=v()
 for(const m of mesh.children){
  if(m.userData.nonSolid)continue
  const positions=m.geometry.attributes.position
  for(let i=0;i<positions.count;i++){
   const x=p.fromBufferAttribute(positions,i).applyMatrix4(m.matrix).dot(axis)
   lo=Math.min(lo,x);hi=Math.max(hi,x)
  }
 }
 return {lo,hi}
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

export function worktable({R,world,body,kit,id,scene,cam,canvas,floor,code,parts,material,available,leave,join,changed,notify,sound,velocities,transfer}){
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
 const links=new Map(),extras=new Map(),vacant=new Set()
 const loose=key=>free.get(key)??links.get(key)?.child
 function ownerOf(key){
  if(loose(pack)?.bundle.includes(key))key=pack
  while(links.has(key))key=links.get(key).parent.key
  return key
 }
 const off=key=>free.has(ownerOf(key))||vacant.has(key)
 // Unilateral contact transfers forces through the surfaces alone. An
 // independently moving end plate is never carried by the shell's grip.
 const members=[reg.follow,kit.basePlate,reg.support].filter(k=>k&&reg.joints[k].kind!=='L')
 const bundleOf=key=>loose(pack)?.docks?.get(key)
 const piece=key=>loose(key)??bundleOf(key)?.member
 const carriedGroups=new Set(),spilled=new Set(),splits=[]
 function* bodies(){
  for(const e of free.values()){
   yield e
   if(e.attached)yield* e.attached
  }
  for(const group of carriedGroups)yield* group.attached
  yield* extras.values()
  yield* spilled
 }
 const precision=()=>world.integrationParameters.normalizedAllowedLinearError*world.lengthUnit
 // Range only picks up a released pointer's alignment grip. It never joins a part.
 const gripRange=e=>e.radius*.44+precision()
 function relative(e,home){
  const reference=bundleOf(e.key)?loose(pack):parentOf(e.key)
  if(!reference&&velocities)return velocities(e.key,home.p)
  const carrier=reference?.b??body
  return {linear:v().copy(carrier.velocityAtPoint(home.p)),angular:v().copy(carrier.angvel())}
 }
 function target(e){
  const mate=bundleOf(e.key)
  if(!mate){
   const parent=parentOf(e.key),home=targetOf(e,body)
   if(!parent)return home
   const mount=targetOf(parent,body),q=quat().copy(parent.b.rotation()).multiply(mount.q.invert())
   return {p:home.p.sub(mount.p).applyQuaternion(q).add(parent.b.translation()),q:q.multiply(home.q)}
  }
  const {b}=loose(pack),q=quat().copy(b.rotation())
  return {p:mate.mid.clone().applyQuaternion(q).add(b.translation()),q}
 }
 const status=key=>{
  if(vacant.has(key))return '已离位'
  if(off(key))return key!==ownerOf(key)?(bundleOf(key)?.member?'随匣取下':'随组取下'):free.get(key).caught?'已松开':'已取下'
  const slot=list.get(key)
  if(!slot)return ''
  return available(slot)?'在位':kit.inside.layout.items[slot.index]?.hidden?'已隐藏':'已离位'
 }
 const uncovered=()=>off(layer[4])||off(layer[1])
 kit.benchOff=o=>off(owners.get(o))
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
  for(const o of owners.keys())if(o.visible&&kit.benchOff(o)){
   hidden.add(o);o.visible=false
  }
  if((off(pack)||bare)&&cutaway.visible){hidden.add(cutaway);cutaway.visible=false}
 }
 function refresh(){
  lit.clear();guide.clear()
  pickables.length=0
  if(!open)return
  for(const [o,key] of owners)if(!off(key)&&!o.userData.nonSolid)pickables.push(o)
  for(const e of bodies())if(e.slot&&(piece(e.key)===e||extras.has(e.mesh)))pickables.push(...e.mesh.children.filter(m=>!m.userData.nonSolid))
  const slot=list.get(selected)
  if(!slot||operate)return
  const item=piece(selected)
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
  overlay(lit,!item?slot.loose:item.mesh.children.filter(o=>o.visible),accent)
  if(free.has(selected))overlay(guide,mate?.nodes??slot.loose,ghost)
 }
 function select(key,msg=''){
  if(key&&!list.has(key))return
  const e=free.get(key)
  if(e?.caught)e.blocker=blocked(e)??e.blocker
  selected=key;notice=msg;refresh();notify()
 }

 function blocked(e){
  const hits=new Map(),mounted=new Map(parts().map(p=>[p.c,p.key]))
  const actors=new Map([...bodies()].map(item=>[item.b.handle,item.key]))
  for(const {b} of [e,...(e.attached??[])])for(let i=0;i<b.numColliders();i++){
   const c=b.collider(i)
   world.contactPairsWith(c,d=>world.contactPair(c,d,m=>{
    if(!m.numSolverContacts()||d.parent()?.isFixed())return
    const key=mounted.get(d)??actors.get(d.parent()?.handle)
    if(!list.has(key)||ownerOf(key)===ownerOf(e.key))return
    // A speculative contact can carry no load. Rank the actual reactions
    // rather than the number of triangles or handles in another world.
    let impulse=0
    for(let i=0;i<m.numContacts();i++)impulse+=m.contactImpulse(i)
    if(impulse>0)hits.set(key,(hits.get(key)||0)+impulse)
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
 function spawn(model,key,source,saved){
  const {mesh,size,mid}=model,slot=list.get(key)
  // Simulation can advance between frames. Read the present carrier pose.
  if(!model.template){
   mesh.quaternion.copy(body.rotation())
   mesh.position.copy(mid).applyQuaternion(mesh.quaternion).add(body.translation())
   mesh.updateMatrixWorld(true)
  }
  const b=releaseBody(R,world,mesh,source,material(slot??list.get(pack)),model.template)
  // Predict surface contacts up to the piece's own swept radius. If a
  // corner can outrun this in one step, switch to hard swept CCD.
  b.setSoftCcdPrediction(size.length()/2)
  const e={key,slot,b,mesh,size,radius:size.length()/2,prediction:b.softCcdPrediction(),checks:0,root:kit.root}
  for(const m of mesh.children)m.userData.owner=key
  scene.add(mesh)
  if(saved){
   // Save restoration is the only operation that writes a stored pose.
   const p=v(...saved.p),q=quat().fromArray(saved.q).normalize()
   if(valid(saved.frame,7)&&Math.hypot(...saved.frame.slice(3))>.9){
    const ref=mesh.children[0]
    p.add(v().fromArray(saved.frame).applyQuaternion(q))
    q.multiply(quat().fromArray(saved.frame,3)).multiply(ref.quaternion.clone().invert()).normalize()
    p.sub(ref.position.clone().applyQuaternion(q))
   }
   b.setTranslation(p,true);b.setRotation(q,true)
   if(saved.v)b.setLinvel(v(...saved.v),true)
   if(saved.w)b.setAngvel(v(...saved.w),true)
   e.caught=!!saved.joint
  }else{
   const velocity=model.template?null:velocities?.(slot?key:pack,v().copy(b.worldCom()))
   b.setLinvel(velocity?.linear??body.velocityAtPoint(b.worldCom()),true)
   b.setAngvel(velocity?.angular??body.angvel(),true)
  }
  return e
 }
 function item(key,model,saved){
  const {mid,size}=model,slot=list.get(key)
  if(key===pack){
   const wall=slot.loose.indexOf(kit.mag.children[0])
   if(wall!==-1)model.mesh.children[wall].userData.shell=true
  }
  model.mesh.userData.bearing=reg.joints[key]?.kind==='R'
  const e=spawn(model,key,parts(key).filter(x=>x.row==null),saved)
  if(key===reg.follow||key===reg.support)e.drawing=model.drawing??(key===reg.follow?kit.inside.follower:kit.inside.support).matrix.toArray()
  e.pivot=slot.loose[0].matrixWorld.clone().invert().multiply(kit.root.matrixWorld)
   .multiply(new T.Matrix4().makeTranslation(...mid.toArray()))
  const view=v(0,0,1).applyQuaternion(cam.quaternion).applyQuaternion(kit.root.quaternion.clone().invert())
  const toward=v(0,0,Math.sign(Math.abs(mid.z)>.065?mid.z:view.z)||1)
  if(key===pack&&reg.code!=='C027')toward.set(0,-1,0).applyQuaternion(kit.socket.quaternion)
  else if(Math.abs(mid.z)<.185&&size.z<Math.max(size.x,size.y)*1.35){
   if(size.x>.25&&Math.abs(mid.y)<.75&&Math.max(size.z,size.y)<.81&&size.x>3.9*Math.max(size.z,size.y))
    toward.set(Math.sign(mid.x)||1,0,0)
   else if(Math.abs(mid.y)>.18&&size.y<1.35&&size.x<3.2)
    toward.set(0,Math.sign(mid.y),0)
  }
  e.approach=saved?.axis?v(...saved.axis).normalize():toward
  return e
 }
 // A disconnected mounting can carry an intact subassembly. The root is in
 // free; each descendant retains a physical two-body joint in links.
 function collect(e){
  const attached=[]
  if(e.docks)attached.push(...e.bundle.map(k=>e.docks.get(k).member),...e.contents)
  for(const {child,parent} of links.values())if(parent===e){
   collect(child)
   attached.push(child,...child.attached)
  }
  e.attached=attached
 }
 function parentOf(key){
  const row=reg.joints[key]
  if(!row)return
  if(row.kind==='S'){
   if(row.ends.length!==2||!row.ends.every(off)||ownerOf(row.ends[0])!==ownerOf(row.ends[1]))return
  }else if(!['F','R','T','C','P'].includes(row.kind))return
  return piece(row.ends[0])
 }
 function link(parent,child){
  const row=reg.joints[child.key]
  const joints=row.kind==='S'?springEnds(R,world,row.ends.map(piece),child):[linkPieces(R,world,parent,child,row,body)]
  child.lift=child.returning=null
  links.set(child.key,{parent,child,joints})
  free.delete(child.key)
  collect(free.get(ownerOf(parent.key)))
 }
 function unlink(key){
  const {child,joints}=links.get(key),root=free.get(ownerOf(key))
  for(const joint of joints)world.removeImpulseJoint(joint,true)
  root.lift=root.returning=null
  links.delete(key);free.set(key,child)
  collect(root)
  for(const [k,connection] of links)if(connection.joints.length===2&&!parentOf(k))unlink(k)
  return child
 }
 function dependents(e){
  for(const [key,row] of Object.entries(reg.joints)){
   if(!row.ends.includes(e.key)||off(key)||!row.ends.every(off))continue
   // A member with another support still on the fixture remains on it.
   // Contact-only pieces get no joint: gravity and faces determine movement.
   // A live unilateral body already has its six degrees of freedom.
   // Its own contacts determine when it actually leaves the fixture.
   if(row.kind==='L'&&parts(key).some(p=>p.passive))continue
   const child=one(key)
   if(!child)continue
   const parent=parentOf(key)
   if(parent)link(parent,child)
   dependents(child)
  }
 }
 function connect(e){
  e.bundle=members.filter(k=>e.docks.get(k).member)
  collect(carriedGroups.has(e)?e:free.get(ownerOf(pack)))
  connectGroup(R,world,e,reg.joints)
 }
 function freeGuide(group){
  const dock=group.docks.get(reg.follow)
  if(!dock?.member||!dock.guide)return
  const axis=group.axis.clone().applyQuaternion(group.b.rotation())
  const x=v().copy(dock.member.b.translation()).sub(group.b.translation()).dot(axis)
  if(dock.guide.lo<=x&&x<=dock.guide.hi)return
  // A transient impact can tilt a slider. Project the actual moving
  // vertices at the rim instead of using their initial orientation.
  const local=axis.applyQuaternion(quat().copy(dock.member.b.rotation()).invert())
  const extent=span(dock.member.mesh,local)
  if(x+extent.hi>=dock.guide.lo&&x+extent.lo<=dock.guide.hi)return
  // No guide faces remain alongside this piece. Drop its slider joint,
  // preserving the current body, and free an unanchored spring as well.
  const release=d=>{
   const part=d.member
   d.member=null
   if(carriedGroups.has(group))extras.set(part.mesh,part)
   else free.set(part.key,part)
   part.b.wakeUp()
  }
  release(dock)
  const spring=group.docks.get(reg.support)
  if(spring?.member&&!reg.joints[reg.support].ends.some(k=>k===group.key||group.docks.get(k)?.member))release(spring)
  connect(group)
  dirty=true;refresh();notify()
 }
 function content(i,saved,restorePose,copy){
  const nodes=[]
  kit.inside.rounds[i].traverse(m=>{if(m.isMesh)nodes.push(m)})
  const model=copy?copy(i,nodes):copyGroup(nodes,solid,kit.root)
  const row=spawn(model,pack+'/'+i,parts(pack).filter(p=>p.row===i),restorePose?restorePose(model.mid,saved):saved)
  row.row=i
  return row
 }
 function groupOf(e,model,saved,copy){
  const ghosts=new Map(kit.inside.entries.map(o=>[o.m,o.ghost]))
  e.shell=e.mesh.children.map((m,i)=>({m,solid:m.material,ghost:ghosts.get(e.slot.loose[i])??m.material}))
  const axes=copy?quat():kit.mag.quaternion
  e.axis=v(0,1,0).applyQuaternion(axes)
  e.hinge=v(0,0,1).applyQuaternion(axes)
  e.drawing={}
  e.docks=new Map();e.joints=new Map();e.contents=[]
  const guide=v(1,0,0).applyQuaternion(axes)
  const abs=axis=>v(Math.abs(axis.x),Math.abs(axis.y),Math.abs(axis.z))
  // Older saves stored a single compound pose. Restore its member frames
  // from that pose once, before the first integration step.
  function memberPose(mid,pose){
   if(!saved||savedPose(pose))return pose
   const q=quat().copy(e.b.rotation()),p=mid.clone().applyQuaternion(q).add(e.b.translation())
   return {p:p.toArray(),q:q.toArray(),v:v().copy(e.b.velocityAtPoint(p)).toArray(),w:v().copy(e.b.angvel()).toArray()}
  }
  for(const key of members){
   const slot=list.get(key),child=copy?copy(key,slot.loose):copyGroup(slot.loose,solid,kit.root)
   if(key===reg.follow||key===reg.support)e.drawing[key]=child.drawing??(key===reg.follow?kit.inside.follower:kit.inside.support).matrix.toArray()
   const mid=child.mid.clone().sub(model.mid)
   const nodes=child.mesh.children.map(m=>m.clone())
   const dock={mid,nodes,kind:reg.joints[key].kind,half:abs(e.axis).dot(child.size)/2,edge:guide.clone().multiplyScalar(abs(guide).dot(child.size)/2)}
   if(dock.kind==='T')dock.guide=span(e.mesh,e.axis)
   for(const m of nodes){m.position.add(mid);m.updateMatrix()}
   e.docks.set(key,dock)
   if((copy||!free.has(key)&&!vacant.has(key))&&(!saved?.bundle||saved.bundle.includes(key)))dock.member=item(key,child,memberPose(mid,saved?.members?.[key]))
  }
  const all=parts(pack),rows=new Set(all.filter(p=>p.row!=null).map(p=>p.row))
  for(const i of rows){
   const pose=saved?.contents?.[i]
   const present=copy&&!saved?i<e.stock:saved?(saved.contents?savedPose(pose):i<saved.stock):all.some(p=>p.row===i&&p.c.isEnabled())
   if(!present)continue
   e.contents.push(content(i,pose,(mid,pose)=>memberPose(mid.clone().sub(model.mid),pose),copy))
  }
  connect(e)
  if(reg.code!=='C027'){
   e.kind='mag'
   e.handLocal=copy?new T.Matrix4().makeScale(...kit.mag.scale.toArray()).invert().multiply(new T.Matrix4().makeTranslation(...model.mid.toArray())):
    kit.mag.matrixWorld.clone().invert().multiply(e.mesh.matrixWorld)
  }
 }
 // Duplicate original drawing frames, not the current state of the other
 // inventory. Only vertex buffers and materials are shared between copies.
 function drawing(p,q,stock,saved){
  const {inside,mag}=kit,root=new T.Group()
  root.position.copy(p);root.quaternion.copy(q);root.updateMatrixWorld(true)
  const plate=new T.Group(),wire=new T.Group()
  inside.stackParts(stock,-1,plate,wire)
  const frames=new Map([[reg.follow,plate],[reg.support,wire]])
  for(const [k,node] of frames)if(valid(saved?.[k],16))new T.Matrix4().fromArray(saved[k]).decompose(node.position,node.quaternion,node.scale)
  return (key,nodes)=>{
   let base=mag,at=v(),rotation=quat(),sy=1
   const node=frames.get(key)
   if(node){
    base=key===reg.follow?inside.follower:inside.support
    at.copy(node.position).multiply(mag.scale);rotation.copy(node.quaternion);sy=node.scale.y
   }else if(Number.isInteger(key)){
    base=inside.rounds[key]
    const pos=inside.stockPose(key,-1,stock,v(),quat())
    at.copy(pos.p);rotation.copy(pos.q)
   }
   const scale=mag.scale.clone();scale.y*=sy
   const local=new T.Matrix4().compose(at,rotation,scale).multiply(base.matrixWorld.clone().invert())
   const model=copyGroup(nodes,solid,root,local)
   model.template={p:at.sub(model.mid),q:rotation,sy}
   if(node){node.updateMatrix();model.drawing=node.matrix.toArray()}
   return model
  }
 }
 function spare(p,q,stock,saved){
  kit.root.updateMatrixWorld(true)
  const copy=drawing(p,q,stock,saved?.drawing)
  const model=copy(pack,list.get(pack).loose)
  const e=item(pack,model,saved)
  e.permanent=true;e.stock=stock;e.wear=saved?.wear??0
  carriedGroups.add(e)
  groupOf(e,model,saved,copy)
  e.mesh.userData.stock=e.stock=e.contents.length
  e.mesh.userData.wear=e.wear
  dirty=true
  return e
 }
 // A slot names its current occupant. A removed original survives a swap
 // under its own mesh/body identity, even if the new copy has the same key.
 function receive(e){
  for(const key of members){
   const old=free.get(key)
   if(!e.bundle.includes(key)){
    if(!old)vacant.add(key)
    continue
   }
   vacant.delete(key)
   if(old){
    old.lift=old.returning=null
    free.delete(key);extras.set(old.mesh,old)
   }
  }
  dirty=true;refresh()
 }
 function packPose(e){
  return {...poseOf(e),stock:e.stock,wear:e.wear,bundle:e.bundle.slice(),drawing:e.drawing,
   members:Object.fromEntries(e.bundle.map(k=>[k,poseOf(e.docks.get(k).member)])),
   contents:Object.fromEntries(e.contents.map(row=>[row.row,poseOf(row)]))}
 }
 function separateSnapshot(){
  return {groups:Array.from(carriedGroups,packPose),vacant:[...vacant],
   extras:Array.from(extras.values(),e=>({key:e.key,drawing:e.drawing,...poseOf(e)}))}
 }
 function reloadSeparate(saved){
  const groups=[]
  for(const key of saved.vacant??[])if(members.includes(key)&&!free.has(key))vacant.add(key)
  for(const s of saved.groups??[]){
   if(!savedPose(s)||!Array.isArray(s.bundle)||!Number.isInteger(s.stock))continue
   groups.push(spare(v(...s.p),quat().fromArray(s.q),s.stock,s))
  }
  for(const s of saved.extras??[]){
   if(!members.includes(s.key)||!savedPose(s))continue
   const copy=drawing(v(...s.p),quat().fromArray(s.q),0,{[s.key]:s.drawing})
   const e=item(s.key,copy(s.key,list.get(s.key).loose),s)
   extras.set(e.mesh,e)
  }
  if(vacant.size)taken()
  else refresh()
  world.propagateModifiedBodyPositionsToColliders()
  return groups
 }
 function one(key,saved){
  if(links.has(key))return unlink(key)
  const slot=list.get(key),parent=loose(pack),dock=bundleOf(key)
  if(!slot||free.has(key)||vacant.has(key)||!dock&&!available(slot,saved))return
  if(dock?.member){
   // Detach the existing body. It retains every velocity component and
   // its current local travel, even while the parent is being manipulated.
   const e=dock.member
   parent.lift=parent.returning=null
   dock.member=null;connect(parent)
   free.set(key,e);e.b.wakeUp()
   return e
  }
  kit.root.updateMatrixWorld(true)
  world.propagateModifiedBodyPositionsToColliders()
  const model=copyGroup(slot.loose,solid,kit.root)
  const e=item(key,model,saved)
  free.set(key,e)
  if(key===pack)groupOf(e,model,saved)
  e.stock=leave(e,saved)
  if(e.contents)e.stock=e.contents.length
  if(!saved)splits.push(e,...(e.attached??[]))
  if(e.kind==='mag'){e.mesh.userData.stock=e.stock;e.mesh.userData.wear=e.wear}
  return e
 }
 let updating=false,again=false
 function taken(){
  dirty=true
  if(updating){again=true;return}
  updating=true
  try{
   do{
    again=false
    const removed=splits.splice(0),before=removed.length&&bodyState(body)
    changed(assembly())
    // Independently simulated bodies were never part of the rigid island.
    const rigid=removed.filter(e=>!parts(e.key).some(p=>p.passive))
    if(rigid.length)splitMomentum(before,rigid)
   }while(again)
  }finally{updating=false}
  refresh();notify()
 }
 function detach(keys){
  const items=[]
  for(const key of Array.isArray(keys)?keys:[keys]){
   const e=one(key)
   if(e)items.push(e)
  }
  for(const e of items)dependents(e)
  if(items.length)taken()
  return Array.isArray(keys)?items:items[0]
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
  const preferred=(kit.approach?.[e.key]??e.approach).clone().applyQuaternion(home.q)
  if(e.docks||e.slot.index>=7)return preferred
  world.updateSceneQueries()
  const {positions,indices}=faces(e.mesh)
  const shape=new R.TriMesh(positions,indices)
  const own=new Set([e,...(e.attached??[])].flatMap(o=>parts(o.key).map(p=>p.c)))
  const owned=new Set((e.attached??[]).map(o=>o.b.handle))
  // Query from outside. An outward sweep starting at the seat detects
  // the intended mating contact at t=0 in every direction.
  const crosses=handSweep(R,shape,home)
  const gap=(axis,verify=false)=>{
   const distance=clearance(e,home.p,axis),start=home.p.clone().addScaledVector(axis,distance)
   const seen=new Set()
   let hit
   do{
    hit=world.castShape(start,home.q,axis.clone().negate(),shape,0,distance,true,
     undefined,freeGroup,undefined,e.b,c=>!own.has(c)&&!owned.has(c.parent()?.handle)&&!seen.has(c.handle))
    if(!verify||!hit||hit.time_of_impact>=distance||crosses(hit.collider,axis,distance))break
    seen.add(hit.collider.handle)
   }while(hit)
   // Rapier reports the sweep time as f32. A witness at or beyond
   // the final pose leaves no distance for a second separation query.
   if(!hit||hit.time_of_impact>=distance)return 0
   const rest=distance-hit.time_of_impact
   // A swept query may report a conservative encounter. Test the same
   // two meshes at its witness before ranking the optional hand path.
   const at=home.p.clone().addScaledVector(axis,rest)
   const surface=hit.collider.contactShape(shape,at,home.q,Math.min(rest,precision()*16))
   return Math.max(0,rest-Math.max(0,surface?.distance??0))
  }
  const axes=[preferred,...[v(0,0,1),v(0,0,-1),v(0,1),v(0,-1),v(1),v(-1)]
   .map(a=>a.applyQuaternion(home.q)).filter(a=>a.dot(preferred)<.995)]
  // A lip can be tangent to one axis and bear load along another.
  // Compare oblique approaches when no principal direction is clear.
  const primary=axes.slice()
  for(let i=0;i<primary.length;i++)for(let j=i+1;j<primary.length;j++){
   const a=primary[i],b=primary[j]
   if(Math.abs(a.dot(b))<.01)axes.push(a.clone().add(b).normalize())
  }
  let best=preferred,remaining=Infinity
  if(kit.approach?.[e.key]&&gap(preferred,true)<=precision())return preferred
  for(const axis of axes){
   const d=gap(axis)
   if(d<=precision())return axis
   if(d<remaining){best=axis;remaining=d}
  }
  // Resolve a possible coplanar sweep only when all directions were
  // reported obstructed. Final registration always uses actual motion.
  for(const axis of primary)if(gap(axis,true)<=precision()){
   return axis
  }
  return best
 }
 // A finite overlap of opposed faces has an open end. The optional
 // lifting hand aims for that opening in the moving support's frame.
 // Only forces on the grip move the part, including during the turn.
 function entryFor(e){
  const pair=kit.jointSpace?.bearing
  if(!pair?.carrier||pair.slide!==e.key||off(pair.carrier))return
  const at=kit.handle.position.clone().sub(kit.handleHome)
  return v(pair.entry,pair.clearance.y/2).sub(at)
 }
 function remove(key=selected,manual=false){
  if(!key||free.has(key))return
  const e=one(key)
  if(!e){select(key,'这个部件已离开装配位');return}
  dependents(e)
  if(!manual){
   const entry=entryFor(e)
   const out=entry?v(0,1).applyQuaternion(e.mesh.quaternion):bundleOf(key)?v(0,1):direction(e,{p:e.mesh.position,q:e.mesh.quaternion})
   e.approach.copy(out).applyQuaternion(e.mesh.quaternion.clone().invert())
   const distance=clearance(e,e.mesh.position,out)
   e.lift={p:e.mesh.position.clone().addScaledVector(out,distance),q:e.mesh.quaternion.clone(),time:0,span:distance,entry}
  }
  selected=key;notice='';taken()
  return e
 }
 function disposeBody(e){
  world.removeRigidBody(e.b)
  scene.remove(e.mesh)
 }
 function discardGroup(e){
  carriedGroups.delete(e);spilled.delete(e)
  for(const child of e.attached??[]){
   if(links.get(child.key)?.child===child)links.delete(child.key)
   disposeBody(child)
  }
  disposeBody(e)
  if(free.get(e.key)===e)free.delete(e.key)
 }
 function passMagazine(){
  const e=free.get(pack)
  if(!e)return
  free.delete(pack)
  for(const {m,solid} of e.shell){m.material=solid;m.castShadow=true}
  e.permanent=true;e.lift=e.returning=null
  carriedGroups.add(e)
  taken()
  return e
 }
 function seat(e){
  const dock=bundleOf(e.key),parent=parentOf(e.key)
  if(dock){
   dock.member=e
   e.lift=e.returning=null
   free.delete(e.key)
   connect(loose(pack))
   taken()
  }else if(parent){
   link(parent,e)
   taken()
  }else{
   const previous=bodyState(body)
   if(!join(e)){
    e.returning=null
    notice=off(layer[1])?'承接件已取下，装配位悬空。':'装配位已有另一件。'
    notify();return
   }
   free.delete(e.key)
   for(const child of e.attached??[])links.delete(child.key)
   const carrier=e.attached?.find(o=>o.key===pack)
   if(carrier)join(carrier)
   taken()
   // Recombine momenta after the mounted mass was recomputed, while
   // the independent bodies still contain their last solver velocities.
   transfer?.(e,previous)
   discardGroup(e)
  }
  notice='已装回'+e.slot.name;sound('tap');notify()
 }
 function fit(key=selected,direct=false){
  const e=free.get(key)
  if(!e)return
  e.lift=null
  const home=target(e),onTray=!!bundleOf(e.key)
  const near=home.p.distanceTo(e.b.translation())<=gripRange(e)
  const entry=!direct&&entryFor(e)
  const forward=direct||near&&!entry?null:entry?v(0,1).applyQuaternion(home.q):onTray?v(0,1,0):direction(e,home)
  const local=!onTray&&forward?.clone().applyQuaternion(home.q.clone().invert())
  const from=v().copy(e.b.translation())
  const side=!onTray&&forward&&e.kind!=='mag'&&Math.abs(forward.z)<.5?Math.sign(from.z-home.p.z||1)*1.62:0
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
  const crosses=forward&&Math.abs(forward.z)>.85&&from.clone().sub(home.p).dot(forward)<0
  if(crosses)high=Math.max(high,floor+e.radius+.2)
  const lift=(free.size>1||crosses)&&from.y<high-.16&&forward?from.setY(high):null
  e.blocker=e.hit=null;e.caught=false
  // Carry across the table before rising when the opening faces away
  // from the pickup side. The waypoint is a hand target, not a body pose.
  const across=crosses
   ?from.clone().addScaledVector(forward,home.p.clone().sub(from).dot(forward)+distance):null
  e.returning=e.returning?null:{time:0,forward,local,side,distance,lift,across,entry}
  notice=e.returning?'正在对位，拖动可打断':'已松手'

  notify()
 }
 function rotate(){
  const e=free.get(selected)??(off(selected)&&detach(selected))
  if(!e)return
  e.returning=e.lift=null
  const axis=v(0,0,1).applyQuaternion(cam.quaternion)
  e.b.applyTorqueImpulse(axis.applyMatrix3(inertia(e.b)).multiplyScalar(7),true)
  dirty=true
 }
 // A lifting hand supports weight throughout the solver substeps. A single
 // pre-step gravity impulse would leave a systematic alignment error.
 const loads=new Map()
 function assist(e,p,q,dt,moving,mate){
  const {b}=e,d=pull(e,p,q,dt,moving,mate)
  if(!d.joined&&!loads.has(b)){
   // Balance the live load at the grip. The member forces themselves still
   // act on the shell through their actual contacts and connections.
   const force=v().copy(world.gravity).multiplyScalar(-b.mass()),torque=v()
   for(const other of e.attached??[]){
    const f=v().copy(world.gravity).multiplyScalar(-other.b.mass())
    force.add(f)
    torque.add(v().copy(other.b.worldCom()).sub(b.worldCom()).cross(f))
   }
   b.addForce(force,true);b.addTorque(torque,true);loads.set(b,{force,torque})
  }
  return d
 }
 function before(){
  for(const [b,{force,torque}] of loads)if(b.isValid()){
   b.addForce(force.negate(),true);b.addTorque(torque.negate(),true)
  }
  loads.clear()
  if(grip?.entry&&extras.has(grip.entry.mesh))dragAt(grip.entry.b,grip,world.timestep,world.gravity)
  for(const e of free.values()){
   const {b}=e,holding=grip?.entry===e
   if(b.isSleeping()&&!e.returning&&!e.lift&&!holding)continue
   const home=e.returning||e.caught||holding||e.lift?.entry?target(e):null
   if(e.caught&&home.p.distanceTo(b.translation())>gripRange(e)&&!blocked(e)){
    e.caught=false;e.blocker=null
    if(e.key===selected)notice=''
    notify()
   }
   if(holding){
    if(home.p.distanceTo(b.translation())>gripRange(e))grip.departed=true
    dragAt(b,grip,world.timestep,world.gravity)
   }else if(e.lift){
    const entry=e.lift.entry&&entryFor(e)
    const p=entry?home.p.add(entry.applyQuaternion(home.q)):e.lift.p
    const d=assist(e,p,entry?home.q:e.lift.q,world.timestep,entry&&relative(e,home))
    // The hand can still be settling after a long lift. End the pull
    // on sustained lack of progress, not elapsed wall time in flight.
    const remaining=d.position+e.radius*d.angle+(d.speed+e.radius*d.spin)*world.timestep
    const ok=entry?remaining<=precision():d.position<gripRange(e)&&d.speed<.62&&d.spin<.52
    if(e.lift.prior==null||remaining+precision()<e.lift.prior){
     e.lift.prior=remaining;e.lift.time=0
    }else e.lift.time+=world.timestep
    if(ok||e.lift.time>.46+e.lift.span/15){
     if(ok&&entry){
      const up=v(0,1).applyQuaternion(home.q)
      e.lift={p:p.addScaledVector(up,e.lift.span),q:home.q,time:0,span:e.lift.span}
     }else if(ok&&!e.lift.clear&&(e.approach.y>.9||Math.abs(e.lift.p.x)>5.4)){
      const away=v(0,0,1.62*Math.sign(v(0,0,1).applyQuaternion(cam.quaternion).z||1))
      e.lift={p:e.lift.p.clone().add(away),q:e.lift.q,time:0,clear:true,span:1.62}
     }else if(ok&&e.lift.clear&&Math.abs(e.lift.p.x)>5.4){
      const p=e.lift.p.clone();p.x=Math.sign(p.x)*3.7
      e.lift={p,q:e.lift.q,time:0,clear:true,span:p.distanceTo(e.lift.p)}
     }else{
      e.lift=null
      if(!ok)obstructed(e,true)
     }
    }
   }else if(e.returning){
    // A loose carrier can keep settling after the alignment begins.
    // Use the current rigid body pose, independent of render cadence.
    const back=e.returning
    const dock=bundleOf(e.key)
    if(!back.brace&&dock&&!back.lift&&!back.forward&&home.p.y<floor+e.radius+.02){
     const parent=loose(pack),p=v().copy(parent.b.translation())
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
    const {forward,brace,lift,side,across,entry}=back
    if(forward&&back.local)forward.copy(back.local).applyQuaternion(home.q)
    if(entry)home.p.add((entryFor(e)??v()).applyQuaternion(home.q))
    if(brace&&loose(pack)===brace.parent&&!brace.parent.returning&&grip?.entry!==brace.parent){
     assist(brace.parent,brace.p,brace.q,world.timestep)
    }
    if(lift){
     home.p.copy(lift)
     if(home.p.distanceTo(b.translation())<.12)e.returning.lift=null
    }else if(back.across){
     home.p.copy(back.across)
     if(home.p.distanceTo(b.translation())<.1)back.across=null
    }else if(forward){
     home.p.addScaledVector(forward,back.distance)
     home.p.z+=back.side
     home.p.y=Math.max(floor+.17,home.p.y)
     if(back.side&&home.p.distanceTo(b.translation())<.1)back.side=0
    }
    const atMount=!forward&&!lift&&!entry
    const motion=atMount||entry&&!forward?relative(e,home):null
    if(motion){
     motion.previous=back.previous
     back.previous=home
    }
    const d=assist(e,home.p,home.q,world.timestep,motion,atMount&&{radius:e.radius,tolerance:precision()})
    // Evaluate the whole contact envelope, not just the body's centre.
    // The two mating frames must coincide within solver precision over
    // the next integration interval. A blocked grip never overrides contact.
    const error=d.position+e.radius*d.angle
    // A carried container may have a moving load. The approach goal can
    // advance inside its open mouth. The final contact tolerance stays
    // exactly the same as for an individual part.
    // A grazing hand path needs lateral convergence to the transform's
    // f32 roundoff before pulling into the contact. This changes only
    // the aim of the hand, never the remaining travel or seat tolerance.
    const roundoff=32*2**-23*(1+home.p.length()+e.radius)
    const approach=e.docks?Math.min(e.size.x,e.size.y,e.size.z)/2:roundoff
    if(forward&&!lift&&!across&&!side){
     const lateral=v().copy(b.translation()).sub(home.p)
     lateral.addScaledVector(forward,-lateral.dot(forward))
     if(error+(d.speed+e.radius*d.spin)*world.timestep<=Math.max(precision(),approach)&&lateral.length()<=approach)back.forward=null
    }
    if(!forward&&entry&&error+(d.speed+e.radius*d.spin)*world.timestep<=precision()){
     back.entry=null;back.previous=null
    }
    if(d.joined)seat(e)
    else{
     back.time+=world.timestep
     if(entry!==back.entry||lift!==back.lift||across!==back.across||forward!==back.forward||side!==back.side){
      // Compare only approaches to the same hand target.
      back.prior=null;back.pause=0
     }else if(back.prior==null||error+precision()<back.prior){
      back.prior=error;back.pause=0
     }else back.pause+=world.timestep
     if(back.pause>.5&&blocked(e)){
      e.returning=null;obstructed(e)
     }
    }
   }
   if(free.has(e.key)&&(e.lift?.time>.22||e.returning?.pause>.1)&&!(++e.checks%12))e.hit=blocked(e)??e.hit
  }
  for(const group of [loose(pack),...carriedGroups])if(group){
   freeGuide(group)
   if(!group.contents.length)continue
   // Losing contact with the tray does not destroy an inventory body.
   // Only its accounting changes after its whole extent clears the shell.
   const inv=quat().copy(group.b.rotation()).invert()
   const local=v(),box=new T.Box3().setFromCenterAndSize(v(),group.size)
   for(let i=group.contents.length-1;i>=0;i--){
    const entry=group.contents[i]
    local.copy(entry.b.worldCom()).sub(group.b.translation()).applyQuaternion(inv)
    if(box.distanceToPoint(local)<=entry.radius)continue
    spilled.add(entry);group.contents.splice(i,1)
    group.attached.splice(group.attached.indexOf(entry),1)
    if(links.get(group.key)?.child===group)collect(free.get(ownerOf(group.key)))
    group.mesh.userData.stock=group.stock=group.contents.length
    dirty=true
   }
  }
  const gravity=v().copy(world.gravity).length()
  // Members of a moving subassembly can all travel a carrier radius
  // in one step. Share the largest speculative sweep, so an attached
  // small part does not enter time-of-impact handling by itself. Free
  // contents have no joint and keep their own sweep when they spill.
  const ranges=new Map()
  for(const e of free.values())if(e.attached?.length){
   let reach=e.radius
   for(const child of e.attached)if(links.get(child.key)?.child===child)reach=Math.max(reach,child.radius)
   ranges.set(e,reach)
   for(const child of e.attached)if(links.get(child.key)?.child===child)ranges.set(child,reach)
  }
  for(const e of bodies()){
   const {b}=e
   const range=ranges.get(e)??e.prediction
   if(range!==undefined&&b.softCcdPrediction()!==Math.fround(range))b.setSoftCcdPrediction(range)
   if(b.isSleeping())continue
   const sweep=needsSweep(e,world.timestep,gravity,b.softCcdPrediction())
   if(sweep!==b.isCcdEnabled())b.enableCcd(sweep)
  }
 }
 function sync(frame){
  mask()
  grid.visible=open
  for(const e of bodies()){
   if(e.shell&&e.cutaway!==kit.inside.visible){
    e.cutaway=kit.inside.visible
    for(const {m,solid,ghost} of e.shell){m.material=e.cutaway?ghost:solid;m.castShadow=!e.cutaway}
   }
   const pose=frame?.[e.b.handle]
   e.mesh.position.copy(pose?.[0]??e.b.translation())
   e.mesh.quaternion.copy(pose?.[1]??e.b.rotation())
   e.mesh.updateMatrixWorld(true)
   if(e.docks)for(const dock of e.docks.values())for(const m of dock.nodes)m.matrixWorld.multiplyMatrices(e.mesh.matrixWorld,m.matrix)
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
  const hand=grip,held=hand.entry
  grip=null
  if(held){
   dirty=true;notice=''
   if(extras.has(held.mesh)){notify();return}
   if(hand.departed&&target(held).p.distanceTo(held.b.translation())<=gripRange(held))fit(held.key,true)
   else if(blocked(held)){obstructed(held,true);return}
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
   const key=hit.object.userData.owner??owners.get(hit.object)
   const extra=extras.get(hit.object.parent)
   select(extra?null:key)
   grip={key,extra,id:e.pointerId,x:e.clientX,y:e.clientY,point:hit.point.clone()}
   canvas.setPointerCapture(e.pointerId)
  }else if(!grip||grip.id!==e.pointerId)return
  else if(e.type==='pointermove'){
   const dx=e.clientX-grip.x,dy=grip.y-e.clientY
   if(!grip.entry&&Math.hypot(dx,dy)>(e.pointerType==='touch'?6:3)){
    grip.departed=free.has(grip.key)
    const held=grip.extra??free.get(grip.key)??remove(grip.key,true)
    if(held){
     grip.entry=held;held.returning=held.lift=null
     grip.at=grip.point.clone()
     grip.arm=grip.point.clone().sub(held.b.translation()).applyQuaternion(quat().copy(held.b.rotation()).invert())
     held.blocker=held.hit=null;held.caught=false
     notice='松手后自由落下';notify()
    }
   }
   if(grip.entry)grip.p=v(dx,dy,0).multiplyScalar(2*cam.right/rect.width).applyQuaternion(cam.quaternion).add(grip.at)
  }else end()
  e.preventDefault();e.stopImmediatePropagation()
 }
 function snapshot(){
  const rows=[...free.values(),...Array.from(links.values(),o=>o.child)].map(e=>{
   const {key}=e
   const s={key,...poseOf(e),axis:e.approach.toArray()}
   if(e.caught)s.joint=true
   if(links.has(key))s.parent=links.get(key).parent.key
   if(e.slot.uid)s.uid=e.slot.uid
   else if(e.slot.outline)s.outline=e.slot.outline
   if(key===pack){
    Object.assign(s,packPose(e))
   }
   return s
  })
  for(const row of spilled)rows.push({row:row.row,...poseOf(row)})
  return rows
 }
 function restore(saved){
  if(!Array.isArray(saved))return
  for(const s of saved){
   if(!savedPose(s)||s.bundle&&!Array.isArray(s.bundle)||s.axis&&!valid(s.axis,3))continue
   if(Number.isInteger(s.row)&&kit.inside.rounds[s.row]){
    spilled.add(content(s.row,s))
    continue
   }
   const field=s.uid?'uid':'outline'
   const key=s[field]&&s[field]!==list.get(s.key)?.[field]?[...list.values()].find(o=>o[field]===s[field]&&!off(o.key))?.key:s.key
   if(list.has(key)&&!off(key))one(key,s)
   // Earlier saves could contain a contact-only piece in the bundle.
   // Retain its recorded free pose without recreating the obsolete joint.
   if(key===pack)for(const k of s.bundle??[]){
    if(reg.joints[k]?.kind==='L'&&savedPose(s.members?.[k])&&!off(k))one(k,s.members[k])
   }
  }
  for(const elastic of [false,true])for(const s of saved){
   if(!s?.parent||!free.has(s.key)||elastic!==(reg.joints[s.key].kind==='S'))continue
   if(parentOf(s.key)?.key===s.parent)link(piece(s.parent),free.get(s.key))
  }
  if(free.size||spilled.size){
   taken()
   // before() queries the restored faces before Rapier's first step.
   world.propagateModifiedBodyPositionsToColliders()
  }
 }
 function focus(){
  const slot=list.get(selected)
  if(!slot)return
  const e=piece(selected)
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
    const group=[b,...(e.attached??[]).map(o=>o.b)]
    const own=new Set(group.map(o=>o.handle))
    for(const member of group)for(let i=0;i<member.numColliders();i++){
     const c=member.collider(i)
     world.contactPairsWith(c,d=>world.contactPair(c,d,m=>{
      if(!m.numSolverContacts()||own.has(d.parent()?.handle))return
      contacts+=m.numSolverContacts()
      table||=d.parent()?.isFixed()
      other||=d.parent()?.handle!==body.handle&&!d.parent()?.isFixed()
     }))
    }
    return {key,stock,contacts,table,other,p:here.toArray(),q:quat().copy(b.rotation()).toArray(),screen:point.toArray(),
     blocker:e.blocker,mass:group.reduce((n,x)=>n+x.mass(),0),colliders:group.reduce((n,x)=>n+x.numColliders(),0),
     rest:group.every(x=>x.isSleeping()),returning:!!e.returning,mating:!!e.returning,
     source:parts(key).filter(x=>x.c.isEnabled()).length}
   })}
 }
 function dispose(){
  unclothe()
  for(const e of bodies())scene.remove(e.mesh)
  scene.remove(grid,lit,guide)
  grid.geometry.dispose();grid.material.dispose();accent.dispose();ghost.dispose()
  delete kit.benchOff;delete kit.benchMissing
 }
 function live(){
  for(const e of bodies())if(e.returning||e.lift||!e.b.isSleeping())return true
  return !!grip
 }
 return {list,layer,reg,detach,bodies,piece,spare,receive,separateSnapshot,reloadSeparate,discardGroup,passMagazine,unclothe,sync,select,off,status,ownerOf,assembly,remove,fit,rotate,focus,free,mask,dispose,restore,snapshot,state,refresh,pointer,end,before,
  get selected(){return selected},get notice(){return notice},
  get dirty(){return dirty},saved(){dirty=false},
  get open(){return open},set open(v){end();open=v;operate=false;refresh()},
  get operate(){return operate},set operate(v){end();operate=v;refresh();notify()},
  get active(){return live()},get grabbed(){return !!grip},get dragKey(){return grip?.entry?.key},
  record(){return free.size||carriedGroups.size||extras.size||spilled.size?Object.fromEntries([...bodies()].map(e=>[e.b.handle,[e.b.translation(),e.b.rotation()]])):null}
 }
}
