// Re-use geometry, not descriptors: each instance gets its own transform,
// collision mask, material and mass when mounted on the free rigid body.
const cache=new WeakMap()
export function looseShape(R,geometry,scale,shell=false,allowPrism=true,bearing=false){
 const {attributes:{position},index}=geometry
 const prev=cache.get(geometry)
 const key=[position.version,index?.version,scale.x,scale.y,scale.z,shell,allowPrism,bearing].join('/')
 if(prev?.key===key&&prev.position===position&&prev.index===index&&prev.R===R)
  return prev.shapes.map(s=>new R.ColliderDesc(s))
 const shapes=[]
 let extra=15
 for(const {p,f} of components(position,index,scale)){
  // A drawn container encloses other bodies. Preserve every wall triangle
  // as a thin shell instead of filling the entire interior as a solid hull.
  if(!shell&&convex(p,f))shapes.push(new R.ConvexPolyhedron(p,f))
  // A prism decomposition adds internal caps. Keep the original triangles
  // when these descriptors are also used for surface mass integration.
  else if(shell||!allowPrism||!prisms(R,p,f,shapes)){
   let flags=R.TriMeshFlags.DELETE_DEGENERATE_TRIANGLES
   const paired=closed(p,f)
   // Keep a swept wire's continuous surface together. Cutting through each
   // turn creates artificial rims and can kick a small coil into hard CCD.
   const wire=geometry.type==='TubeGeometry'
   if(!wire&&extra&&f.length>=(paired?1024:129)*3){
    const count=Math.min(extra+1,Math.ceil(f.length/(32*3)))
    patches(R,p,f,flags,count,shapes)
    extra-=count-1
    continue
   }
   // Spatial subdivision opens seams even when the source was closed.
   // Every source face still collides. Only the intact surface has both
   // neighbours for edge correction. A hollow skin needs both sides.
   if(!shell&&(wire||paired&&!(bearing&&perforatedPlate(p,f))))flags|=R.TriMeshFlags.FIX_INTERNAL_EDGES
   shapes.push(new R.TriMesh(p,f,flags))
  }
 }
 cache.set(geometry,{key,position,index,R,shapes})
 return shapes.map(s=>new R.ColliderDesc(s))
}

// Rendering can batch disconnected islands and duplicate shared vertices
// along UV seams. Recover each island before deciding how to represent it.
function components(position,index,scale){
 const seen=new Map(),points=[],parent=[],tri=[],edge=new Map()
 const ids=new Uint32Array(position.count)
 for(let i=0;i<position.count;i++){
  const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
  const key=Math.round(x*1e6)+','+Math.round(y*1e6)+','+Math.round(z*1e6)
  let j=seen.get(key)
  if(j===undefined){
   j=seen.size;seen.set(key,j)
   points.push(x*scale.x,y*scale.y,z*scale.z)
  }
  ids[i]=j
 }
 function root(i){
  while(parent[i]!==i)i=parent[i]=parent[parent[i]]
  return i
 }
 const at=i=>ids[index?index.getX(i):i],n=index?.count??position.count,N=seen.size
 // Two closed solids can meet at a single vertex without sharing a face.
 // Connect triangles through common edges, keeping such solids separate.
 function join(x,y,k){
  const key=Math.min(x,y)*N+Math.max(x,y),prev=edge.get(key)
  if(prev===undefined)edge.set(key,k);else parent[root(k)]=root(prev)
 }
 for(let i=0;i<n;i+=3){
  const a=at(i),b=at(i+1),c=at(i+2)
  if(a===b||b===c||a===c)continue
  const k=parent.length;parent.push(k)
  join(a,b,k);join(b,c,k);join(c,a,k)
  tri.push(a,b,c)
 }
 const groups=new Map()
 for(let j=0;j<tri.length;j++){
  const r=root(Math.floor(j/3)),i=tri[j]
  if(!groups.has(r))groups.set(r,{p:[],f:[],local:new Map()})
  const {p,f,local}=groups.get(r)
  if(!local.has(i)){
   local.set(i,p.length/3)
   p.push(points[3*i],points[3*i+1],points[3*i+2])
  }
  f.push(local.get(i))
 }
 return Array.from(groups.values(),({p,f})=>({p:Float32Array.from(p),f:Uint32Array.from(f)}))
}

// On a flat through-hole the two skins and the bore meet at a rim.
// A projected edge normal can point across the hole. Preserve both local
// faces there. For a paired triangular surface V - F/2 = 2 - 2*genus.
function perforatedPlate(p,f){
 if(p.length/3-f.length/6>=2)return false
 for(let axis=0;axis<3;axis++){
  const first=p[axis]
  let second
  for(let k=axis+3;k<p.length;k+=3){
   if(p[k]===first||p[k]===second)continue
   if(second!==undefined){second=undefined;break}
   second=p[k]
  }
  if(second!==undefined)return true
 }
 return false
}

// Rapier's internal-edge correction can discard contacts on the boundary
// of a thin, open surface. Only smooth a mesh with paired half-edges.
function closed(p,f){
 const n=p.length/3,rim=new Set()
 for(let i=0;i<f.length;i++){
  const a=f[i],b=f[i%3===2?i-2:i+1]
  if(!rim.delete(b*n+a))rim.add(a*n+b)
 }
 return !rim.size
}

// Small spatial patches let Rapier reject distant faces before a mesh/mesh
// contact. A dense concave pair may otherwise allocate hundreds of thousands
// of empty manifolds. Keep every source triangle once, including at rims.
function patches(R,p,f,flags,count,out){
 const centers=new Float32Array(f.length)
 for(let j=0;j<f.length;j+=3)for(let k=0;k<3;k++)
  centers[j+k]=p[3*f[j]+k]+p[3*f[j+1]+k]+p[3*f[j+2]+k]
 function divide(ids,n){
  if(n>1){
   const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity]
   for(const j of ids)for(let k=0;k<3;k++){
    lo[k]=Math.min(lo[k],centers[j+k]);hi[k]=Math.max(hi[k],centers[j+k])
   }
   const span=hi.map((x,k)=>x-lo[k]),axis=span.indexOf(Math.max(...span))
   ids.sort((a,b)=>centers[a+axis]-centers[b+axis])
   const left=n>>1,mid=Math.floor(ids.length*left/n)
   divide(ids.slice(0,mid),left);divide(ids.slice(mid),n-left)
   return
  }
  const local=new Map(),points=[],faces=[]
  for(const j of ids)for(let k=j;k<j+3;k++){
   const a=f[k]
   if(!local.has(a)){
    local.set(a,local.size)
    points.push(p[3*a],p[3*a+1],p[3*a+2])
   }
   faces.push(local.get(a))
  }
  out.push(new R.TriMesh(Float32Array.from(points),Uint32Array.from(faces),flags))
 }
 divide(Array.from({length:f.length/3},(_,i)=>i*3),count)
}

// A closed genus-zero surface needs opposite half-edges and convex folds.
// Pass the original triangles to Rapier, never a hull across an opening.
export function convex(p,f){
 const n=p.length/3
 if(n<4||f.length!==6*(n-2))return false
 const edges=new Map()
 for(let i=0;i<f.length;i+=3){
  const a=f[i],b=f[i+1],c=f[i+2]
  edges.set(a*n+b,c);edges.set(b*n+c,a);edges.set(c*n+a,b)
 }
 if(edges.size!==f.length)return false
 for(const [ab,c] of edges){
  const a=Math.floor(ab/n),b=ab%n,d=edges.get(b*n+a)
  if(d===undefined)return false
  const x=p[3*b]-p[3*a],y=p[3*b+1]-p[3*a+1],z=p[3*b+2]-p[3*a+2]
  const u=p[3*c]-p[3*a],v=p[3*c+1]-p[3*a+1],w=p[3*c+2]-p[3*a+2]
  const i=y*w-z*v,j=z*u-x*w,k=x*v-y*u,area=Math.hypot(i,j,k)
  if(area<1e-12||i*(p[3*d]-p[3*a])+j*(p[3*d+1]-p[3*a+1])+k*(p[3*d+2]-p[3*a+2])>area*2e-6)return false
 }
 return true
}

// A player's flat extrusion has matching caps, including holes and concave
// outlines. Each cap triangle spans one solid prism. Open surfaces, bevels
// and curved shells keep their actual triangle mesh instead.
const prismFaces=Uint32Array.of(0,2,1,3,4,5,0,1,3,1,4,3,1,2,4,2,5,4,2,0,5,0,3,5)
function prisms(R,p,f,shapes){
 for(const axis of [2,1,0]){
  const lo=p[axis]
  let hi=lo
  for(let i=axis+3;i<p.length;i+=3){
   if(p[i]===lo)continue
   if(hi!==lo&&hi!==p[i]){hi=lo;break}
   hi=p[i]
  }
  if(hi===lo)continue
  const key=i=>Math.round(p[3*i+(axis+1)%3]*1e6)+','+Math.round(p[3*i+(axis+2)%3]*1e6)
  const top=new Map(),bottom=[]
  for(let i=0;i<p.length/3;i++)if(p[3*i+axis]===hi)top.set(key(i),i)
  if(top.size*6!==p.length)continue
  const cap=new Set()
  for(let i=0;i<f.length;i+=3){
   const a=f[i],b=f[i+1],c=f[i+2],side=p[3*a+axis]
   if(p[3*b+axis]!==side||p[3*c+axis]!==side)continue
   if(side===hi)cap.add([a,b,c].sort((a,b)=>a-b).join())
   else bottom.push([a,b,c])
  }
  if(!cap.size||cap.size!==bottom.length||f.length!==6*(bottom.length+top.size))continue
  const pieces=[]
  for(const base of bottom){
   const other=base.map(i=>top.get(key(i)))
   if(!cap.delete([...other].sort((a,b)=>a-b).join()))break
   const pts=new Float32Array(18)
   ;[...other,...base].forEach((j,k)=>pts.set(p.subarray(j*3,j*3+3),k*3))
   pieces.push(new R.ConvexPolyhedron(pts,prismFaces))
  }
  if(!cap.size){shapes.push(...pieces);return true}
 }
 return false
}
