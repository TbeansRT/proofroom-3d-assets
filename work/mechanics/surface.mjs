import {closedCell} from './cells.mjs'
import {makeShape} from './geometry.mjs'
import * as T from 'three'
import R from './native/solver.mjs'
import {check} from './math.mjs'

// SI adaptation of the original sheet model. No thickness is invented for
// an open shell. The caller supplies the measured mass of this game asset.
const {Matrix3,Matrix4,Quaternion}=T
const v=(...a)=>new T.Vector3(...a)
// A thin surface has mass even when it encloses no volume (wire, sheet,
// split shell). Integrate the quadratic moments on the collision triangles.
// The three edge midpoints integrate a polynomial of degree 2 exactly.
function sheet(p,i){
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
 return {area,center:v(x,y,z),covariance}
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


// Use the original vertex stream. A material group can carry a texture or a
// non-bearing ink decal. A decal has no surface density or solid backing.
export function makeSurface({meshes,cells},mass){
  check(Number.isFinite(mass)&&mass>0,'薄壳必须注明原面积质量')
  check(Array.isArray(meshes)&&meshes.length,'薄壳缺少实际三角面')
  const geometry=new T.BufferGeometry()
  let count=0,faces=0
  for(const m of meshes){
    check(m.vertices?.length>=9&&m.vertices.length%3===0&&m.indices?.length>=3&&m.indices.length%3===0,'三角面清单不完整')
    count+=m.vertices.length/3
    faces+=m.indices.length
  }
  const positions=new Float32Array(count*3),indices=new Uint32Array(faces)
  const normals=new Float32Array(count*3),uv=new Float32Array(count*2)
  const active=[]
  let base=0,at=0
  for(const [i,m] of meshes.entries()){
    const size=m.vertices.length/3
    check(m.vertices.every(x=>Number.isFinite(x)&&Number.isFinite(Math.fround(x))),'非有限曲面点')
    check(m.indices.every(j=>Number.isInteger(j)&&j>=0&&j<size),'曲面索引越界')
    positions.set(m.vertices,base*3)
    if(m.normals?.length===size*3)normals.set(m.normals,base*3)
    if(m.uv?.length===size*2)uv.set(m.uv,base*2)
    geometry.addGroup(at,m.indices.length,i)
    for(const j of m.indices){
      indices[at++]=base+j
      if(!m.nonSolid)active.push(base+j)
    }
    base+=size
  }
  geometry.setIndex(new T.BufferAttribute(indices,1))
  geometry.setAttribute('position',new T.BufferAttribute(positions,3))
  geometry.setAttribute('uv',new T.BufferAttribute(uv,2))
  geometry.computeVertexNormals()
  const n=geometry.attributes.normal.array
  for(let i=0;i<n.length;i+=3){
    if(Math.hypot(normals[i],normals[i+1],normals[i+2])>0){
      n[i]=normals[i];n[i+1]=normals[i+1];n[i+2]=normals[i+2]
    }
  }
  const triangles=new Uint32Array(active)
  const {area,center,covariance}=sheet(positions,triangles)
  const {principal,frame}=tensor(center,covariance,mass)
  check(principal.toArray().every(t=>t>0&&Number.isFinite(t)),'薄壳惯量无效')
  if(cells){
    // The visible triangles of a closed support describe both sides of a
    // volume. Use their own convex cells to prevent an inverted two-sided
    // normal under compression. Keep all original surface mass per cell.
    const chunks=meshes.filter(m=>!m.nonSolid).map(closedCell)
    if(chunks.length&&chunks.every(Boolean)){
      for(const cell of chunks){
        const p=sheet(cell.vertices,cell.indices)
        cell.mass=mass*p.area/area
        cell.props=tensor(p.center,p.covariance,cell.mass)
      }
      return {geometry,area,colliders:()=>chunks.map(c=>
        R.ColliderDesc.convexMesh(c.vertices,c.indices)
          .setMassProperties(c.mass,c.props.center,c.props.principal,c.props.frame))}
    }
  }
  return {geometry,area,colliders:()=>[
    R.ColliderDesc.trimesh(positions,triangles,R.TriMeshFlags.MERGE_DUPLICATE_VERTICES|R.TriMeshFlags.DELETE_DEGENERATE_TRIANGLES)
      .setMassProperties(mass,center,principal,frame)
  ]}
}

// New convex drawings may choose a reproducible cap fan without altering the
// user's pen order, displayed triangles, or the first point used by a clamp.
function orderedPlate(shape){
  const drawing=makeShape(shape),cells=drawing.colliders()
  // Leave multiple cells and all triangles (including shallow folds) intact.
  if(cells.length!==1)return drawing
  const {vertices:v,indices}=cells[0].shape,n=v.length/2
  if(n<=9)return drawing
  let k=0
  for(let i=3;i<n;i+=3)if(v[i]<v[k]||v[i]===v[k]&&v[i+1]<v[k+1])k=i
  if(!k)return drawing
  const caps=v.slice()
  for(const z of [0,n]){
    caps.set(v.subarray(z+k,z+n),z)
    caps.set(v.subarray(z,z+k),z+n-k)
  }
  return {...drawing,colliders:()=>[R.ColliderDesc.convexMesh(caps,indices)]}
}

// Repeat a drawing, never a mutable collider. Each body receives its own
// mass-properties descriptor and a separate handle in the physical world.
export function shapeOf(spec,cache){
  const key=spec.shape
  if(key.type==='plate'&&key.capStart==='minXY'&&!key.holes?.length)return orderedPlate(key)
  if(key.type!=='sheet')return makeShape(key)
  if(!cache)return makeSurface(key,spec.mass)
  let entry=cache.get(key)
  if(!entry||entry.mass!==spec.mass){
    entry={drawing:makeSurface(key,spec.mass),mass:spec.mass}
    cache.set(key,entry)
  }
  return entry.drawing
}
