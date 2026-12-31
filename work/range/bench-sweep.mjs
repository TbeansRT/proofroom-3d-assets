import {Vector3 as V,Box3} from 'three'

// A conservative cast can touch a coplanar seam all the way along a
// clear path. Check continuous triangle overlap in the proposed hand
// direction. This query never changes any contact in the physics world.
function triangles(data,q,p){
 const points=[],out=[]
 for(let i=0;i<data.vertices.length;i+=3)points.push(new V().fromArray(data.vertices,i).applyQuaternion(q).add(p))
 const indices=data.indices
 for(let i=0;i<indices.length;i+=3){
  const a=points[indices[i]],b=points[indices[i+1]],c=points[indices[i+2]]
  const edges=[b.clone().sub(a),c.clone().sub(b),a.clone().sub(c)]
  const normal=edges[0].clone().cross(edges[1])
  if(normal.lengthSq()>0)out.push({a,b,c,edges,normal,box:new Box3().setFromPoints([a,b,c])})
 }
 return out
}

const cross=new V()
function crosses(a,b,axis,distance,eps){
 let low=0,high=distance
 function apart(n){
  const mag=n.length()
  if(!mag)return false
  const u=a.a.dot(n),v=a.b.dot(n),w=a.c.dot(n)
  const x=b.a.dot(n),y=b.b.dot(n),z=b.c.dot(n)
  const min=Math.min(x,y,z)-Math.max(u,v,w),max=Math.max(x,y,z)-Math.min(u,v,w)
  const speed=n.dot(axis),gap=mag*eps
  if(Math.abs(speed)*distance<=gap)return min>=-gap||max<=gap
  const pad=max-min>2*gap?gap:0
  const left=(min+pad)/speed,right=(max-pad)/speed
  low=Math.max(low,Math.min(left,right))
  high=Math.min(high,Math.max(left,right))
  return low>high
 }
 if(apart(a.normal)||apart(b.normal))return false
 for(const e of a.edges)for(const f of b.edges)if(apart(cross.crossVectors(e,f)))return false
 for(const t of [a,b])for(const e of t.edges)if(apart(cross.crossVectors(e,axis)))return false
 return true
}

export function handSweep(R,shape,home){
 let moving
 const obstacles=new Map()
 const origin=new V().copy(home.p),box=new Box3(),span=new V()
 return (other,axis,distance)=>{
  if(![R.ShapeType.TriMesh,R.ShapeType.ConvexPolyhedron].includes(other.shapeType()))return true
  moving??=triangles(shape,home.q,origin)
  if(!obstacles.has(other))obstacles.set(other,triangles({vertices:other.vertices(),indices:other.indices()},other.rotation(),other.translation()))
  const faces=obstacles.get(other)
  // Retest only within transform roundoff of the original f32 vertices.
  const eps=4*2**-23*Math.max(1,origin.length(),distance)
  span.copy(axis).multiplyScalar(distance)
  for(const a of moving){
   box.copy(a.box).translate(span).union(a.box)
   for(const b of faces)if(box.intersectsBox(b.box)&&crosses(a,b,axis,distance,eps))return true
  }
  return false
 }
}
