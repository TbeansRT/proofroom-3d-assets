import {Vector3,Quaternion,Matrix4,Matrix3} from 'three'
import {metre} from './connections.mjs'
// Reference mass and total triangulated area of the unedited library.
export const sheetDensity=9.416/11.149735642497497
const v=(...a)=>new Vector3(...a)
const basis=q=>new Matrix3().setFromMatrix4(new Matrix4().makeRotationFromQuaternion(q))

// A thin surface has mass even when it encloses no volume (wire, sheet,
// split shell). Integrate the quadratic moments on the collision triangles.
// The three edge midpoints integrate a polynomial of degree 2 exactly.
function sheet(c){
 const p=c.vertices(),i=c.indices()
 let area=0,x=0,y=0,z=0,xx=0,yy=0,zz=0,xy=0,xz=0,yz=0
 const a=v(),b=v(),d=v(),s=v(),t=v()
 function edge(a,b,weight){
  const u=(a.x+b.x)*.5,w=(a.y+b.y)*.5,h=(a.z+b.z)*.5
  x+=u*weight;y+=w*weight;z+=h*weight
  xx+=u*u*weight;yy+=w*w*weight;zz+=h*h*weight
  xy+=u*w*weight;xz+=u*h*weight;yz+=w*h*weight
 }
 for(let k=0;k<i.length;k+=3){
  a.fromArray(p,3*i[k]);b.fromArray(p,3*i[k+1]);d.fromArray(p,3*i[k+2])
  const q=s.subVectors(b,a).cross(t.subVectors(d,a)).length()/6
  area+=q*3
  edge(a,b,q);edge(b,d,q);edge(d,a,q)
 }
 if(!area)throw new Error('无面积的碰撞面不能充当实体')
 x/=area;y/=area;z/=area
 xx=xx/area-x*x;yy=yy/area-y*y;zz=zz/area-z*z
 xy=xy/area-x*y;xz=xz/area-x*z;yz=yz/area-y*z
 const covariance=new Matrix3().set(xx,xy,xz,xy,yy,yz,xz,yz,zz)
 return {area:area*metre**2,center:v(x,y,z),covariance}
}
// Jacobi diagonalization of the symmetric central inertia, once per body.
function tensor(center,covariance,mass){
 const [xx,xy,xz,,yy,yz,,,zz]=covariance.elements
 const matrix=[[yy+zz,-xy,-xz],[-xy,xx+zz,-yz],[-xz,-yz,xx+yy]],s=v()
 const axes=[v(1,0,0),v(0,1,0),v(0,0,1)]
 for(let n=0;n<8;n++){
  let changed=false
  for(const [u,w] of [[0,1],[0,2],[1,2]]){
   const delta=matrix[u][w]
   if(Math.abs(delta)<=Number.EPSILON*(matrix[u][u]+matrix[w][w]))continue
   const angle=.5*Math.atan2(2*delta,matrix[u][u]-matrix[w][w])
   const cs=Math.cos(angle),sn=Math.sin(angle),k=3-u-w
   const aa=matrix[u][u],bb=matrix[w][w],ak=matrix[u][k],bk=matrix[w][k]
   matrix[u][u]=aa*cs*cs+bb*sn*sn+2*delta*cs*sn
   matrix[w][w]=aa*sn*sn+bb*cs*cs-2*delta*cs*sn
   matrix[u][w]=matrix[w][u]=0
   matrix[u][k]=matrix[k][u]=ak*cs+bk*sn
   matrix[w][k]=matrix[k][w]=bk*cs-ak*sn
   s.copy(axes[u]);axes[u].multiplyScalar(cs).addScaledVector(axes[w],sn)
   axes[w].multiplyScalar(cs).addScaledVector(s,-sn)
   changed=true
  }
  if(!changed)break
 }
 return {center,covariance,principal:v(matrix[0][0],matrix[1][1],matrix[2][2]).multiplyScalar(mass),
  frame:new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(...axes)).normalize()}
}

export function weigh(parts,materials,density){
 for(const p of parts){
  const {area,center,covariance}=sheet(p.c)
  const mat=materials[p.index],mass=area*density*(mat?.weight??1)
  const q=p.tensor=tensor(center,covariance,mass)
  if(p.scaled||p.actor?.stretch)p.rest={center,covariance,scale:p.scale??1}
  p.c.setMassProperties(mass,q.center,q.principal,q.frame)
  p.mass=p.c.mass()
  p.c.setFriction(.66*(mat?.friction??1));p.c.setRestitution(.13*(mat?.bounce??1))
 }
}
// Accumulate mass, first moments and the six raw second moments in double
// precision. A succession of f32 principal-axis decompositions is sensitive
// to the order in which a compound's hundreds of collision patches arrive.
function add(sum,part,pos,rot){
 const {mass,tensor:{center,covariance}}=part
 const {x,y,z}=v().copy(center).applyQuaternion(rot).add(pos)
 const r=basis(rot),a=r.clone().multiply(covariance).multiply(r.transpose()).elements
 sum[0]+=mass
 sum[1]+=mass*x;sum[2]+=mass*y;sum[3]+=mass*z
 sum[4]+=mass*(a[0]+x*x);sum[5]+=mass*(a[4]+y*y);sum[6]+=mass*(a[8]+z*z)
 sum[7]+=mass*(a[1]+x*y);sum[8]+=mass*(a[2]+x*z);sum[9]+=mass*(a[5]+y*z)
}
function resolve(sum){
 const mass=sum[0],x=sum[1]/mass,y=sum[2]/mass,z=sum[3]/mass
 const xx=sum[4]/mass-x*x,yy=sum[5]/mass-y*y,zz=sum[6]/mass-z*z
 const xy=sum[7]/mass-x*y,xz=sum[8]/mass-x*z,yz=sum[9]/mass-y*z
 return tensor(v(x,y,z),new Matrix3().set(xx,xy,xz,xy,yy,yz,xz,yz,zz),mass)
}
function deform(part){
 const rest=part.rest
 if(!rest)return
 // A flexible member redistributes its existing mass as it changes length.
 const x=(part.target??1)/rest.scale,y=part.height??1
 if(rest.x===x&&rest.y===y)return
 rest.x=x;rest.y=y
 const d=new Matrix3().set(x,0,0,0,y,0,0,0,1)
 part.tensor=tensor(rest.center.clone().multiply(v(x,y,1)),d.clone().multiply(rest.covariance).multiply(d),part.mass)
}
const islands=new WeakMap()
function prepare(body,parts){
 const fixed=new Float64Array(10),moving=[],frames=new Map()
 const zero=v(),identity=new Quaternion()
 const inv=new Quaternion().copy(body.rotation()).invert(),origin=body.translation()
 for(const part of parts){
  const c=part.c
  if(part.passive||c.parent()?.handle!==body.handle)continue
  if(part.carrier!==body){
   // Every patch's positive mass is stored on the part. Count it once on
   // the rigid island; zero collision density introduces no locked axes.
   part.carrier=body;part.mass=c.mass()
   c.setMass(0)
   part.local={p:v().copy(c.translation()).sub(origin).applyQuaternion(inv),
    q:inv.clone().multiply(new Quaternion().copy(c.rotation()))}
  }
  if(!part.actor&&!part.content){
   if(c.isEnabled())add(fixed,part,part.local.p,part.local.q)
   continue
  }
  // One kinematic frame may carry many contact patches. Only combine
  // patches that share both a pose source and a removal key. Deformable
  // surfaces retain separate tensors as their length changes.
  const motion=part.rest?part:part.actor??part.content
  if(!frames.has(motion))frames.set(motion,new Map())
  const group=frames.get(motion)
  if(!group.has(part.key)){
   const entry={part,shape:part}
   group.set(part.key,entry);moving.push(entry)
  }else{
   const entry=group.get(part.key)
   if(!entry.sum){
    entry.sum=new Float64Array(10)
    add(entry.sum,entry.part,zero,identity)
   }
   add(entry.sum,part,zero,identity)
  }
 }
 for(const entry of moving)if(entry.sum)entry.shape={mass:entry.sum[0],tensor:resolve(entry.sum)}
 return {fixed,moving}
}
function location(part){
 if(part.content&&part.last)return part.last
 if(part.actor)return {p:part.actor.node.position,q:part.actor.node.quaternion}
 return part.local
}
// Supply parts for a structural edit. Between edits, only moving colliders
// can change their local frame or occupancy, regardless of camera motion.
export function rebuildIsland(body,parts){
 if(parts)islands.set(body,prepare(body,parts))
 const group=islands.get(body)
 if(!group||!parts&&group.moving.length&&!group.moving[0].part.c.isValid())return
 let changed=!!parts
 for(const entry of group.moving){
  const {part}=entry,active=part.c.isEnabled()
  if(active!==entry.active||active&&part.last!==entry.pose)changed=true
  entry.active=active;entry.pose=part.last
  if(active&&part.rest){
   const old=part.tensor
   deform(part)
   if(old!==part.tensor)changed=true
  }
 }
 if(!changed)return
 const sum=group.fixed.slice()
 for(const {active,part,shape} of group.moving)if(active){
  const {p,q}=location(part)
  add(sum,shape,p,q)
 }
 if(sum[0]){
  const {center,principal,frame}=resolve(sum)
  body.setAdditionalMassProperties(sum[0],center,principal,frame,true)
 }else{
  // Nothing remains on this carrier; every piece now owns its own mass.
  body.setAdditionalMass(0,true)
 }
 body.recomputeMassPropertiesFromColliders()
}

// Take the same mass shares to the loose body's frame before its former
// carrier changes. Local edits to a collider can precede the next step.
export function releaseMass(source,mesh,template){
 const inv=mesh.quaternion.clone().invert(),sum=new Float64Array(10)
 for(const part of source){
  if(template){
   // Reuse the same surface moments in the new local frame. Recompute
   // stretched geometry on a copy so the original tensor remains intact.
   const copy=part.rest?{...part,rest:{...part.rest},height:template.sy}:part
   if(copy!==part)deform(copy)
   add(sum,copy,template.p,template.q)
   continue
  }
  const {c,carrier}=part,local=carrier&&location(part)
  const base=carrier&&new Quaternion().copy(carrier.rotation())
  const p=local?local.p.clone().applyQuaternion(base).add(carrier.translation()):v().copy(c.translation())
  const q=local?base.multiply(local.q):new Quaternion().copy(c.rotation())
  add(sum,part,p.sub(mesh.position).applyQuaternion(inv),inv.clone().multiply(q))
 }
 if(!sum[0])throw new Error('拆出的部件缺少有质量的碰撞面')
 return {mass:sum[0],...resolve(sum)}
}

export function inertia(b){
 const r=basis(new Quaternion().copy(b.rotation()).multiply(new Quaternion().copy(b.principalInertiaLocalFrame())))
 const {x,y,z}=b.principalInertia()
 return r.clone().multiply(new Matrix3().set(x,0,0,0,y,0,0,0,z)).multiply(r.transpose())
}

// Closing a physical connection is an inelastic collision. Preserve both
// momenta about the new centre. Never relocate or immobilize the receiver.
export function transfer(e,target){
 const {body,mass,center,linear,angular}=target
 const origin=body.worldCom(),p=v().copy(linear).multiplyScalar(mass)
 const l=angular.clone().applyMatrix3(target.inertia).add(center.clone().sub(origin).cross(p))
 for(const {b} of [e,...(e.attached??[])]){
  const impulse=v().copy(b.linvel()).multiplyScalar(b.mass())
  p.add(impulse)
  l.add(v().copy(b.angvel()).applyMatrix3(inertia(b))).add(v().copy(b.worldCom()).sub(origin).cross(impulse))
 }
 body.setLinvel(p.divideScalar(body.mass()),true)
 body.setAngvel(l.applyMatrix3(inertia(body).invert()),true)
}
