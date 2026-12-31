import * as T from 'three'

const vec=()=>new T.Vector3(),zero=vec()
const eps=4e-6
// Bake child transforms and root scale, leaving the moving pivot untouched.
// A caller mounting a fixed assembly can bake its whole local matrix instead.
export function faces(root,matrix=new T.Matrix4().makeScale(...root.scale.toArray()),include){
 const pieces=[]
 let n=0,count=0
 function visit(o,m){
  if(o.userData.nonSolid)return
  if(o.isMesh&&(!include||include(o))){
   const {attributes:{position},index}=o.geometry
   pieces.push({position,index,m})
   n+=position.count;count+=index?.count??position.count
  }
  for(const child of o.children){
   child.updateMatrix()
   visit(child,m.clone().multiply(child.matrix))
  }
 }
 visit(root,matrix)
 const positions=new Float32Array(n*3),indices=new Uint32Array(count)
 const p=vec(),box=new T.Box3(),boxes=[]
 let base=0,k=0,r2=0
 for(const {position,index,m} of pieces){
  const part=new T.Box3()
  for(let i=0;i<position.count;i++){
   p.fromBufferAttribute(position,i).applyMatrix4(m).toArray(positions,(base+i)*3)
   p.fromArray(positions,(base+i)*3)
   part.expandByPoint(p);r2=Math.max(r2,p.lengthSq())
  }
  const end=index?.count??position.count
  for(let j=0;j<end;j++)indices[k++]=base+(index?index.getX(j):j)
  box.union(part);boxes.push(part)
  base+=position.count
 }
 return {positions,indices,box,boxes:boxes.length>1?boxes:null,radius:Math.sqrt(r2)}
}
export function actorFaces({node,stretch}){
 return stretch?faces(node,new T.Matrix4().makeScale(1,node.scale.y,node.scale.z)):faces(node)
}
export function meshDesc(R,data){
 return R.ColliderDesc.trimesh(data.positions,data.indices,
  R.TriMeshFlags.MERGE_DUPLICATE_VERTICES|R.TriMeshFlags.DELETE_DEGENERATE_TRIANGLES)
}
// Loose models are assembled from individually closed convex pieces.
// Share seam vertices for the half-edge mesh, never hull a whole assembly.
export function looseFaces(root,scale=root.scale,include){
 const parts=[]
 function visit(o,m){
  if(o.userData.nonSolid)return
  if(o.isMesh){
   if(include&&!include(o))return
   const src=faces(o,m),p=[],ix=[],seen=new Map()
   const ids=src.indices.map(i=>{
    const a=src.positions.subarray(i*3,i*3+3)
    const key=Math.round(a[0]*1e6)+','+Math.round(a[1]*1e6)+','+Math.round(a[2]*1e6)
    if(!seen.has(key)){seen.set(key,p.length/3);p.push(...a)}
    return seen.get(key)
   })
   for(let i=0;i<ids.length;i+=3){
    const a=ids[i],b=ids[i+1],c=ids[i+2]
    if(a!==b&&b!==c&&a!==c)ix.push(a,b,c)
   }
   parts.push({name:o.name,positions:Float32Array.from(p),indices:Uint32Array.from(ix)})
   return
  }
  for(const child of o.children){
   child.updateMatrix()
   visit(child,m.clone().multiply(child.matrix))
  }
 }
 visit(root,new T.Matrix4().makeScale(...scale.toArray()))
 return parts
}
// A query-only local world keeps both triangle acceleration structures alive.
// It has no integration step or external forces.
export function probe(R,world,data){
 return {c:world.createCollider(meshDesc(R,data)),box:data.box,radius:data.radius,data,R}
}
function set(c,p,q){
 c.setTranslation(p);c.setRotation(q)
}
function transform(x){
 return new T.Matrix4().compose(x.p,x.q,new T.Vector3(x.sx??1,1,1))
}
function bounds(a,x){
 return a.box.clone().applyMatrix4(transform(x))
}
// For an axially deforming mesh keep the high-resolution moving surface
// in its own space. Transform only the smaller fixed plate for each query.
function deformContact(a,b,p,q,sx,limit){
 const m=transform({p,q,sx}),inv=m.clone().invert()
 const {positions,indices}=b.data,temp=new Float32Array(positions.length),pt=vec()
 for(let k=0;k<positions.length;k+=3)pt.fromArray(positions,k).applyMatrix4(inv).toArray(temp,k)
 const minScale=Math.min(1,sx)
 const hit=a.c.contactShape(new a.R.TriMesh(temp,indices),zero,new T.Quaternion(),limit/minScale)
 if(!hit)return null
 return {distance:hit.distance*minScale,point1:hit.point1,point2:pt.copy(hit.point2).applyMatrix4(m),
  normal1:vec().copy(hit.normal1).applyNormalMatrix(new T.Matrix3().getNormalMatrix(m))}
}
function crossing(a,b,x){
 if(!bounds(a,x).intersectsBox(b.box))return false
 if(x.sx!==undefined){
  set(a.c,zero,new T.Quaternion())
  return deformContact(a,b,x.p,x.q,x.sx,0)?.distance< -eps
 }
 set(a.c,x.p,x.q)
 return a.c.contactCollider(b.c,0)?.distance< -eps
}
// A drawing can start embedded in a moving part. Only that initial
// intersection gets to clear, never one created during a simulation step.
export function initialOverlap(a,b,x){
 if(crossing(a,b,x))(a.embedded??=new Set()).add(b)
}
// Subtracting float32 witnesses a few micrometres apart can tilt the
// returned normal. A witness inside one planar patch has a unique normal
// given by that triangle. At a crease keep the solver's edge normal.
function planarNormal(data,point,q,normal){
 const triangle=new T.Triangle(),closest=vec(),n=vec()
 let found
 const {indices,positions}=data
 for(let i=0;i<indices.length;i+=3){
  triangle.a.fromArray(positions,3*indices[i])
  triangle.b.fromArray(positions,3*indices[i+1])
  triangle.c.fromArray(positions,3*indices[i+2])
  if(triangle.closestPointToPoint(point,closest).distanceToSquared(point)>eps*eps)continue
  triangle.getNormal(n)
  if(!n.lengthSq())continue
  n.applyQuaternion(q)
  if(n.dot(normal)<0)n.negate()
  if(found&&found.distanceToSquared(n)>eps*eps)return normal
  found??=n.clone()
 }
 return found??normal
}
export function sweep(a,b,from,to){
 const delta=to.p.clone().sub(from.p),distance=delta.length()
 const angle=from.q.equals(to.q)?0:from.q.angleTo(to.q)
 const scaling=from.sx!==undefined,ds=scaling?to.sx-from.sx:0
 const radius=scaling?a.radius*Math.max(1,from.sx,to.sx):a.radius
 const extension=Math.abs(ds)*Math.max(Math.abs(a.box.min.x),Math.abs(a.box.max.x))
 const length=distance+angle*radius+extension
 if(length<1e-9)return null
 // Only reject with the box. The arc sagitta also covers an off-center pivot.
 const start=transform(from),end=transform(to),margin=angle*(angle*radius+2*extension)/8+eps
 // Empty space between disconnected children need not reach a triangle query.
 // These swept boxes only reject disjoint pairs, never generate contacts.
 const box=new T.Box3(),last=new T.Box3()
 function possible(part){
  box.copy(part).applyMatrix4(start).union(last.copy(part).applyMatrix4(end)).expandByScalar(margin)
  return box.intersectsBox(b.box)&&(!b.data.boxes||b.data.boxes.some(piece=>box.intersectsBox(piece)))
 }
 if(!possible(a.box)||a.data.boxes&&!a.data.boxes.some(possible))return null
 // A long tilted mesh can span both guide walls in world space. Test
 // the fixed components in its local frame too. Bound the inverse
 // rotation arc, including the translation of its pivot.
 if(!scaling&&a.data.boxes&&b.data.boxes){
  const u=start.clone().invert(),v=end.clone().invert()
  const r=b.radius+Math.max(from.p.length(),to.p.length())
  const extra=angle*(angle*r+2*distance)/8+eps
  if(!b.data.boxes.some(part=>{
   box.copy(part).applyMatrix4(u).union(last.copy(part).applyMatrix4(v)).expandByScalar(extra)
   return a.data.boxes.some(piece=>box.intersectsBox(piece))
  }))return null
 }
 if(a.embedded?.has(b)){
  if(crossing(a,b,from))return null
  a.embedded.delete(b)
 }
 let at=0
 if(scaling)set(a.c,zero,new T.Quaternion())
 // Near the surface, a float32 cast can skip a subpixel increment. Use
 // the same distance refinement as for rotation at that scale.
 else if(angle===0&&distance>eps*16){
  set(a.c,from.p,from.q)
  const hit=a.c.castCollider(delta,b.c,zero,0,1,false)
  if(!hit)return null
  at=Math.max(0,hit.time_of_impact-2*eps/distance)
 }
 // Conservative advancement for a rotating mesh. No point can travel
 // farther than translation plus radius times the swept angle.
 const p=vec(),q=new T.Quaternion()
 function query(at){
  p.lerpVectors(from.p,to.p,at);q.slerpQuaternions(from.q,to.q,at)
  const limit=length*(1-at)+eps
  if(!scaling)set(a.c,p,q)
  return scaling?deformContact(a,b,p,q,from.sx+at*ds,limit):a.c.contactCollider(b.c,limit)
 }
 for(let i=0;at<=1;i++){
  // Glancing contacts can approach arbitrarily slowly. If the far
  // pose touches, bracket that contact and refine it on the same mesh.
  if(i===36){
   let hi=1,lo=at
   if(!(query(hi)?.distance<=eps))return null
   for(let j=0;j<16&&(hi-lo)*length>eps*.25;j++){
    const mid=(hi+lo)/2
    if(query(mid)?.distance<=eps)hi=mid
    else lo=mid
   }
   at=hi
  }
  const hit=query(at)
  if(!hit)return null
  if(hit.distance<=eps){
   const point=vec().copy(hit.point2)
   const local=vec().copy(hit.point1)
   if(!scaling)local.sub(p).applyQuaternion(q.invert())
   const normal=a.data.name==='openTray'?planarNormal(a.data,local,q.clone().invert(),hit.normal1):hit.normal1
   const path=angle||scaling?local.clone().applyMatrix4(transform(to)).sub(local.applyMatrix4(transform(from))):delta
   if(!at&&path.dot(normal)<=0)return null
   return {at:Math.max(0,at-eps/length),distance:path.length(),point,normal:vec().copy(normal),path}
  }
  // Keep the witnesses on distinct surfaces. Exact coplanarity can
  // produce a zero normal and an undefined contact point in float32.
  at+=(hit.distance-eps*.5)/length
 }
 return null
}
