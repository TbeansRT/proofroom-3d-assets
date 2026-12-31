import {Vector3,Quaternion} from 'three'
import {metre} from './connections.mjs'
const v=()=>new Vector3()
const q=r=>new Quaternion().copy(r)
const metric=x=>Number.isFinite(x)?x:null
const names={F:'固定连接',T:'滑动副',R:'转动副',P:'平面导向',C:'同轴副',S:'弹性连接',L:'单侧接触'}

// All six labels are relative to the live support, never locks on world motion.
// A loose assembly retains only the links whose ends still belong to it.
function connection(bench,key,piece,held,active){
 const {kind,ends,axis}=bench.reg.joints[key]
 const owner=bench.ownerOf(key)
 const axes=Array(6).fill('自由')
 const loaded=(kind,source)=>({kind,source,axes:axes.fill('受力')})
 if(piece&&bench.dragKey===key)return loaded('柔性抓取','抓点弹力')
 if(piece&&(piece.lift||piece.returning))return loaded('辅助施力','对位弹力')
 if(piece&&owner===key)return {kind:'独立散件',source:'世界轴',axes}
 if(kind==='B')return held()?loaded('柔性握持','握点弹力和阻尼'):{kind:'已放手',source:'世界轴',axes}
 const present=k=>piece?bench.piece(k)&&bench.ownerOf(k)===owner:!bench.off(k)
 const missing=ends.find(k=>!present(k))
 // Each spring end on a loose group has its own Rapier spring.
 if(missing&&piece&&kind==='S'){
  const joints=bench.piece(owner).joints
  const end=ends.find(k=>present(k)&&joints?.get(key+'/'+k)?.isValid())
  if(end)return loaded('单端弹性','仅连接 '+end)
 }
 if(missing)return {kind:'支承已断开',source:missing+' 已分离',axes}
 // A bearing can lose its mounting through a missing ancestor. A rigid
 // child can still be fixed relative to its own disconnected parent.
 if(!piece&&kind!=='F'&&active?.[key]===false)return {kind:'支承已断开',source:'上级连接断开',axes}
 const source='相对 '+ends.join(' 和 ')
 // A spring transmits force, not a bilateral stop. L has no bilateral rows.
 if(kind==='S')axes.fill('受力')
 if(kind==='F')axes.fill('固定')
 if(kind==='T'||kind==='R'||kind==='C'||kind==='P'){
  const i='xyz'.indexOf(axis)
  axes.fill('导向')
  if(kind==='C'||kind==='P')axes[0]='自由'
  if(kind==='P')axes[1]=axes[5]='自由'
  if(kind==='C')axes[3]='自由'
  if(kind==='T'||kind==='R'){
   if(i<0)axes.fill('未测')
   else axes[i+(kind==='R'?3:0)]='自由'
  }
 }
 return {kind:names[kind],source,axes,relative:true}
}

// Use each collider's centre and principal frame, including orbital energy
// about the selected centre. Rapier here uses kg, scene units and seconds.
function measure(piece,parts,velocities,key){
 const center=v(),velocity=v(),colliders=[]
 let mass=0,energy=0,normal=0,depth=0
 function add(m,p,linear,angular,r,principal){
  mass+=m
  center.addScaledVector(p,m)
  velocity.addScaledVector(linear,m)
  const w=v().copy(angular).applyQuaternion(r.invert())
  energy+=m*linear.lengthSq()+w.dot(w.clone().multiply(principal))
 }
 if(piece){
  const {b}=piece
  for(let i=0;i<b.numColliders();i++){
   const c=b.collider(i)
   if(c.isEnabled()&&!c.isSensor())colliders.push(c)
  }
  add(b.mass(),b.worldCom(),v().copy(b.linvel()),b.angvel(),
   q(b.rotation()).multiply(q(b.principalInertiaLocalFrame())),b.principalInertia())
 }else{
  for(const {c,mass,tensor,row,passive,normalImpulseSI,penetrationSI} of parts(key)){
   // Numbered payloads are separate inventory objects, not part of the shell.
   if(row!=null||!c.isEnabled()||c.isSensor())continue
   colliders.push(c)
   // Reduced bearing contacts are absent from Rapier's manifolds. Their
   // per-collider reports are already SI, unlike the narrow-phase data.
   normal+=normalImpulseSI??0
   depth=Math.max(depth,penetrationSI??0)
   const rotation=q(c.rotation())
   const point=v().copy(tensor.center).applyQuaternion(rotation).add(c.translation())
   const b=passive&&c.parent()
   const {linear,angular}=b?{linear:v().copy(b.velocityAtPoint(point)),angular:b.angvel()}:velocities(key,point)
   add(mass??c.mass(),point,linear,angular,rotation.multiply(tensor.frame),tensor.principal)
  }
 }
 if(!(mass>0))return null
 center.divideScalar(mass)
 return {center,colliders,normal,depth,speed:velocity.length()*metre/mass,energy:energy*.5*metre**2}
}

// A unilateral normal affects translations along n and rotations along
// (contact point - COM) cross n. These are projections, not six axis locks.
function contacts(world,colliders,center,axes,frame){
 let impulse=0,depth=0
 const normal=v(),arm=v(),projected=v()
 const distance=center.length()
 const open=i=>axes[i]==='自由'||axes[i]==='受力'
 let remaining=axes.filter((_,i)=>open(i)).length
 function mark(vector,offset,scale=1){
  const dir=frame?projected.copy(vector).applyQuaternion(frame):vector
  // Rapier reports float32 positions. Estimate round-off from the input
  // coordinates, not the tiny residual of a central force's cross product.
  const tol=8*2**-23*scale
  for(let i=0;i<3;i++)if(open(offset+i)&&Math.abs(dir.getComponent(i))>tol){
   axes[offset+i]='接触'
   remaining--
  }
 }
 for(const c of colliders)world.contactPairsWith(c,d=>{
  if(!d.isEnabled()||d.isSensor())return
  const sleeping=c.parent().isSleeping()
  world.contactPair(c,d,m=>{
   const count=m.numSolverContacts()
   if(!count)return
   // Sleeping manifolds retain the previous solve's impulses.
   let j=0
   if(!sleeping)for(let i=0,n=m.numContacts();i<n;i++)j+=m.contactImpulse(i)
   impulse+=j
   if(remaining)normal.copy(m.normal())
   for(let i=0;i<count;i++){
    const dist=m.solverContactDist(i)
    if(dist>0&&!j)continue
    depth=Math.max(depth,-dist)
    if(remaining)mark(normal,0)
    if(remaining){
     arm.copy(m.solverContactPoint(i)).sub(center)
     const scale=distance+arm.length()
     mark(arm.cross(normal),3,scale)
    }
   }
  })
 })
 return {impulse:impulse*metre,penetration:depth*metre}
}

export function inspector({world,body,bench,parts,velocities,movement,kit,held}){
 let key=null,origin,latest,sampledAssembly
 function sample(){
  const piece=bench.piece(key)
  const data=measure(piece,parts,velocities,key)
  if(!data)return {key,kind:'未采样',source:'无有效质量',axes:Array(6).fill('未测'),
   displacement:null,speed:null,impulse:null,energy:null,penetration:null}
  const {center,colliders,normal,depth,speed,energy}=data
  origin??=center
  const {relative,...state}=connection(bench,key,piece,held,movement?.assembly?.active)
  let frame=null
  if(relative){
   const base=piece?bench.piece(bench.ownerOf(key)).b:body
   frame=q(base.rotation())
   if(key===bench.reg.follow)frame.multiply(kit.socket.quaternion)
   frame.invert()
  }
  const hit=contacts(world,colliders,center,state.axes,frame)
  // Disjoint domains: narrow-phase contacts, reduced pairs and local stops.
  // Sum normal impulses for this step only, excluding tangential friction.
  const local=piece?null:movement?.reaction?.(key)
  const impulse=hit.impulse+normal+(local?.impulse??0)
  const penetration=Math.max(hit.penetration,depth,local?.penetration??0)
  // A guide reaction can be transverse to the free coordinate.
  // Scalar-only reports contribute to the totals without guessing an axis.
  if(relative&&(local?.impulse>0||local?.penetration>0)){
   for(const i of local.axes?.length?local.axes:[local.axis]){
    if(Number.isInteger(i)&&(state.axes[i]==='自由'||state.axes[i]==='导向'))state.axes[i]='接触'
   }
  }
  return {key,...state,displacement:metric(center.distanceTo(origin)*metre),speed:metric(speed),
   impulse:metric(impulse),energy:metric(energy),penetration:metric(penetration)}
 }
 function step(){
  if(!key)return
  sampledAssembly=movement?.assembly
  latest=sample()
 }
 function read(next){
  if(next!==key){key=next;origin=latest=sampledAssembly=null}
  if(!key)return null
  // Remounting replaces the assembly between a physics step and a UI read.
  const data=latest&&sampledAssembly===movement?.assembly?latest:sample()
  latest=null
  return data
 }
 return {step,read}
}
