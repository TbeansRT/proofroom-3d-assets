import {norm,cross,dot,sub} from './math.mjs'

// Only authored closed cells are eligible. No convex hull approximation.
// Match seam duplicates from the angular parametrization at double precision,
// then check both winding and support at the precision of the f32 vertex list.
export function closedCell(mesh){
  const pts=[],ids=[],indices=[],edges=new Map(),seen=new Map()
  let scale=0
  for(const v of mesh.vertices)scale=Math.max(scale,Math.abs(v))
  if(!scale)return null
  const seam=scale*64*Number.EPSILON
  for(let i=0;i<mesh.vertices.length;i+=3){
    const p=mesh.vertices.slice(i,i+3).map(Math.fround)
    const key=p.map(x=>Math.abs(x)<=seam?0:x).join(',')
    if(!seen.has(key)){seen.set(key,pts.length);pts.push(p)}
    ids.push(seen.get(key))
  }
  if(pts.length<4)return null
  let deviation=0,orientation=0
  for(let i=0;i<mesh.indices.length;i+=3){
    const a=ids[mesh.indices[i]],b=ids[mesh.indices[i+1]],c=ids[mesh.indices[i+2]]
    if(a===b||a===c||b===c)continue
    const n=cross(sub(pts[b],pts[a]),sub(pts[c],pts[a]))
    const area=norm(n)
    if(!area)return null
    const distances=pts.map(p=>dot(n,sub(p,pts[a]))/area)
    const low=Math.min(...distances),high=Math.max(...distances)
    if(!orientation)orientation=high>-low?-1:1
    deviation=Math.max(deviation,orientation>0?high:-low)
    if(deviation>scale*2**-23)return null
    for(const [u,v] of [[a,b],[b,c],[c,a]]){
      const k=u*pts.length+v
      if(edges.has(k))return null
      edges.set(k,v*pts.length+u)
    }
    indices.push(a,...(orientation>0?[b,c]:[c,b]))
  }
  if(!indices.length||pts.length-edges.size/2+indices.length/3!==2)return null
  for(const k of edges.values())if(!edges.has(k))return null
  return {vertices:new Float32Array(pts.flat()),indices:new Uint32Array(indices),deviation,scale}
}
