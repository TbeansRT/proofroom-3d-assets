import * as T from 'three'
import R from './native/solver.mjs'

// Parry treats a triangle normal shorter than f32 epsilon as degenerate and
// merges adjacent faces when their unit normals agree within sqrt(epsilon).
const epsilon = 2**-23
const merged = 1 - Math.sqrt(epsilon)

function sections(profile, n) {
  if (!Number.isSafeInteger(n) || n < 3) throw new RangeError('周向分段须为不少于三的整数')
  if (!Array.isArray(profile) || profile.length < 2) throw new RangeError('轴向轮廓至少需要两点')
  const rows = []
  for (const [i,p] of profile.entries()) {
    if (!Array.isArray(p) || p.length !== 2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1]))
      throw new RangeError('轮廓点须包含有限的轴向坐标和半径')
    const x = Math.fround(p[0]), r = Math.fround(p[1])
    if (!Number.isFinite(x) || (i && x <= rows.at(-1)[0]))
      throw new RangeError('轴向坐标须在求解精度内严格递增')
    if (!Number.isFinite(r) || (r <= 0 && !(i === profile.length-1 && p[1] === 0)))
      throw new RangeError('实体半径须为正，仅最后一点可收尖')
    if (rows.length >= 2) {
      const [a,u] = rows.at(-2), [b,v] = rows.at(-1)
      if ((b-a)*(r-v) === (x-b)*(v-u)) rows.pop()
    }
    rows.push([x,r])
  }
  // The side plane passes through the chord of each polygon, so its axial
  // slope uses the apothem. A non-increasing sequence bounds a convex solid.
  const half = Math.PI/n, cuts = [0]
  let previous
  for (let i=1;i<rows.length;i++) {
    const [x,r] = rows[i], [a,u] = rows[i-1]
    const angle = Math.atan2((r-u)*Math.cos(half),x-a)
    const sideDot = Math.sin(angle)**2 + Math.cos(angle)**2*Math.cos(2*half)
    if (sideDot >= merged || Math.abs(Math.sin(angle)) >= merged)
      throw new RangeError('周向刻面或端面夹角小于求解器可分辨范围')
    // A shallow axial fold also needs a separate cell to retain its ring.
    if (i>1 && (angle>previous || Math.cos(angle-previous)>=merged)) cuts.push(i-1)
    previous = angle
  }
  cuts.push(rows.length-1)
  return {rows,cuts}
}

// Both the full outside surface and each solid cell use these exact rings.
function mesh(rings, begin, end, n) {
  const tip = rings[end].length === 3
  const vertices = new Float32Array(rings.slice(begin,end+1).flat())
  const last = (end-begin)*n, ids = []
  for (let i=1;i<n-1;i++) {
    ids.push(0,i+1,i)
    if (!tip) ids.push(last,last+i,last+i+1)
  }
  for (let k=0;k<last;k+=n) {
    for (let i=0;i<n;i++) {
      const a = k+i, b = k+(i+1)%n
      if (tip && k+n===last) ids.push(a,b,last)
      else ids.push(a,b,b+n, a,b+n,a+n)
    }
  }
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3()
  let volume = 0
  for (let i=0;i<ids.length;i+=3) {
    a.fromArray(vertices,3*ids[i])
    b.fromArray(vertices,3*ids[i+1]).sub(a)
    c.fromArray(vertices,3*ids[i+2]).sub(a)
    b.cross(c)
    if (b.lengthSq()<=epsilon**2) throw new RangeError('回转面三角形在求解精度内退化')
    a.x -= vertices[0]
    volume += a.dot(b)/6
  }
  if (!(Math.fround(volume)>0) || !Number.isFinite(Math.fround(volume)))
    throw new RangeError('实体体积超出求解器范围')
  return {vertices,indices:new Uint32Array(ids),volume}
}

export function makeTurned({profile,segments=48}) {
  const {rows,cuts} = sections(profile,segments)
  const rings = rows.map(([x,r])=>{
    if (r===0) return [x,0,0]
    const ring = []
    for (let i=0;i<segments;i++) {
      const angle = i*2*Math.PI/segments
      ring.push(x,r*Math.cos(angle),r*Math.sin(angle))
    }
    return ring
  })
  const full = mesh(rings,0,rows.length-1,segments)
  const cells = cuts.length===2 ? [full] : cuts.slice(1).map((end,i)=>mesh(rings,cuts[i],end,segments))
  const solid = new T.BufferGeometry()
  solid.setAttribute('position',new T.BufferAttribute(full.vertices,3))
  solid.setIndex(new T.BufferAttribute(full.indices,1))
  const geometry = solid.toNonIndexed()
  geometry.computeVertexNormals()
  // Lighting only. Use the profile normal around each ring, and average
  // neighbouring slopes at smooth joins. Neither ring nor cap vertices move.
  const slopes=rows.slice(1).map(([x,r],i)=>Math.atan2(rows[i][1]-r,x-rows[i][0]))
  const normal=geometry.attributes.normal
  for(let i=0;i<normal.count;i++){
    const j=full.indices[i],k=Math.floor(j/segments)
    if(Math.abs(normal.getX(i))===1||!rows[k][1])continue
    let phi=slopes[k]??slopes[k-1]
    if(k&&k<slopes.length){
      const prev=slopes[k-1]
      if(Math.abs(phi-prev)<Math.PI/6)phi=(prev+phi)/2
      else if(Math.abs(Math.sin(prev)-normal.getX(i))<Math.abs(Math.sin(phi)-normal.getX(i)))phi=prev
    }
    const angle=2*Math.PI*(j%segments)/segments
    normal.setXYZ(i,Math.sin(phi),Math.cos(phi)*Math.cos(angle),Math.cos(phi)*Math.sin(angle))
  }
  return {geometry,volume:full.volume,colliders:()=>cells.map(c=>R.ColliderDesc.convexMesh(c.vertices,c.indices))}
}
