import * as T from 'three'
import R from './native/solver.mjs'

function requireShape(valid, message) {
  if (!valid) throw new RangeError(message)
}

function positive(value, name) {
  requireShape(Number.isFinite(value) && Number.isFinite(Math.fround(value)) && Math.fround(value) > 0,
    name + '须为正的有限数')
  return value
}

const turn = (a, b, c) => (b.x-a.x)*(c.y-a.y) - (b.y-a.y)*(c.x-a.x)
const between = (a, p, b) => (p.x-a.x)*(p.x-b.x) + (p.y-a.y)*(p.y-b.y) <= 0
const twiceArea = ring => ring.reduce((sum, p, i) => sum + turn(ring[0], p, ring[(i+1)%ring.length]), 0)

function intersects(a, b, c, d) {
  const u = turn(a,b,c), v = turn(a,b,d), w = turn(c,d,a), z = turn(c,d,b)
  return (u*v < 0 && w*z < 0) || (u === 0 && between(a,c,b)) || (v === 0 && between(a,d,b))
    || (w === 0 && between(c,a,d)) || (z === 0 && between(c,b,d))
}

function inside(p, ring) {
  let result = false
  for (let i = 0, j = ring.length-1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i]
    if ((a.y > p.y) !== (b.y > p.y) && (turn(a,b,p) > 0) === (b.y > a.y)) result = !result
  }
  return result
}

function contours(outline, holes) {
  requireShape(Array.isArray(holes), '板孔须为轮廓数组')
  const edges = []
  const rings = [outline, ...holes].map((input, index) => {
    requireShape(Array.isArray(input), '板轮廓须为点数组')
    const ring = input.map(p => {
      requireShape(Array.isArray(p) && p.length === 2 && p.every(v => Number.isFinite(v) && Number.isFinite(Math.fround(v))),
        '轮廓顶点须为有限的 XY 坐标')
      return new T.Vector2(Math.fround(p[0]), Math.fround(p[1]))
    })
    if (input.length && input[0][0] === input.at(-1)[0] && input[0][1] === input.at(-1)[1]) ring.pop()
    const n = ring.length
    requireShape(n >= 3, '闭合轮廓至少需要三个顶点')
    ring.forEach((b, i) => {
      const a = ring[(i+n-1)%n], c = ring[(i+1)%n]
      requireShape(!b.equals(c) && (turn(a,b,c) !== 0 || between(a,b,c)), '轮廓包含重合点或回折边')
      for (const [u,v] of edges) {
        if (v !== b && u !== c) requireShape(!intersects(u,v,b,c), '轮廓自交或孔边相交')
      }
      edges.push([b,c])
    })
    const area = twiceArea(ring)
    requireShape(area !== 0, '轮廓面积不能为零')
    if ((area > 0) !== (index === 0)) ring.reverse()
    return ring
  })
  for (const hole of rings.slice(1)) {
    requireShape(inside(hole[0],rings[0]), '孔须完全位于板内')
    for (const other of rings.slice(1)) {
      if (hole !== other) requireShape(!inside(hole[0],other), '孔不能相互包含')
    }
  }
  return rings
}

function triangulate(rings, points) {
  const faces = T.ShapeUtils.triangulateShape(rings[0], rings.slice(1))
  const expected = points.length + 2*(rings.length-1) - 2
  // Earcut may span several collinear hole edges. Split at the original vertices.
  if (faces.length < expected) {
    for (let i = 0; i < faces.length; i++) {
      const t = faces[i]
      for (let j = 0; j < 3; j++) {
        const a = t[j], b = t[(j+1)%3], c = t[(j+2)%3]
        const k = points.findIndex((p,k) => k !== a && k !== b && turn(points[a],points[b],p) === 0 && between(points[a],p,points[b]))
        if (k < 0) continue
        faces[i--] = [a,k,c]
        faces.push([k,b,c])
        break
      }
    }
  }
  requireShape(faces.length === expected && faces.every(([a,b,c]) => turn(points[a],points[b],points[c]) > 0),
    '轮廓无法构成无退化的实体')
  return faces
}

// Flip interior diagonals of skinny triangles by the local Delaunay test.
// Every replacement uses the same four points and a strictly convex quadrilateral.
function improveDiagonals(cells, points) {
  const edges = new Map(), n = points.length
  function set(i,t) {
    cells[i] = t
    for (let j=0;j<3;j++) edges.set(t[j]*n+t[(j+1)%3],i)
  }
  cells.forEach((t,i)=>set(i,t))
  const cot = (a,b,c) => ((a.x-b.x)*(c.x-b.x)+(a.y-b.y)*(c.y-b.y))/turn(a,b,c)
  let changed
  do {
    changed = false
    for (let i=0;i<cells.length;i++) for (let j=0;j<3;j++) {
      const t = cells[i], a = t[j], b = t[(j+1)%3], c = t[(j+2)%3]
      const k = edges.get(a*n+c)
      if (k === undefined || k <= i) continue
      const d = cells[k].find(v=>v!==a && v!==c)
      const A = points[a], B = points[b], C = points[c], D = points[d]
      if (cot(A,B,C)+cot(C,D,A) >= -1e-10 || turn(A,B,D)<=0 || turn(B,C,D)<=0) continue
      edges.delete(a*n+c)
      edges.delete(c*n+a)
      set(i,[a,b,d])
      set(k,[b,c,d])
      changed = true
    }
  } while (changed)
}

function convexCells(faces, points) {
  const cells = faces.slice()
  const startAt = (cell, vertex) => cell.slice(cell.indexOf(vertex)).concat(cell.slice(0,cell.indexOf(vertex)))
  const corner = (cell,i) => turn(points[cell[(i+cell.length-1)%cell.length]], points[cell[i]], points[cell[(i+1)%cell.length]])
  // Rapier 0.17.3 merges adjacent side planes at cos(turn) ~= 0.999655.
  // Retain the split across shallow folds so that its cap fan cannot cut them off.
  const fold = cell => cell.findIndex((v,i)=>{
    const a = points[cell[(i+cell.length-1)%cell.length]], b = points[v], c = points[cell[(i+1)%cell.length]]
    return turn(a,b,c) !== 0 && (b.x-a.x)*(c.x-b.x)+(b.y-a.y)*(c.y-b.y) >
      .99965*Math.sqrt(a.distanceToSquared(b)*b.distanceToSquared(c))
  })
  if (cells.some(t=>fold(t)>=0)) improveDiagonals(cells,points)
  // Remove a shared boundary only if the union is convex.
  for (;;) {
    const edges = new Map()
    let merged = false
    search: for (const [i, cell] of cells.entries()) {
      for (let j = 0; j < cell.length; j++) {
        const a = cell[j], b = cell[(j+1)%cell.length]
        const k = edges.get(b*points.length + a)
        edges.set(a*points.length + b, i)
        if (k === undefined) continue
        const poly = startAt(cell,b).concat(startAt(cells[k],a).slice(1,-1))
        if (!poly.every((_,s) => corner(poly,s) >= 0) || fold(poly)>=0) continue
        cells[k] = poly
        cells.splice(i,1)
        merged = true
        break search
      }
    }
    if (!merged) break
  }
  return cells.map(cell => {
    const simple = cell.filter((_,i) => corner(cell,i) !== 0)
    const i = fold(simple)
    // An indivisible shallow triangle must start the side fan at the fold.
    return i < 0 ? simple : startAt(simple,simple[i])
  })
}

function prism(points, half, faces, rings) {
  const vertices = [], indices = [], n = points.length
  for (const z of [-half,half]) for (const p of points) vertices.push(p.x,p.y,z)
  for (const [a,b,c] of faces) indices.push(a,c,b, a+n,b+n,c+n)
  let base = 0
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = base+i, b = base+(i+1)%ring.length
      indices.push(a,b,b+n, a,b+n,a+n)
    }
    base += ring.length
  }
  return {vertices: new Float32Array(vertices), indices: new Uint32Array(indices)}
}

function convexPrism(polygon,half) {
  const cap = polygon.slice(2).map((_,i) => [0,i+1,i+2])
  return prism(polygon,half,cap,[polygon])
}

function extruded({vertices,indices},cells,volume) {
  const solid = new T.BufferGeometry()
  solid.setAttribute('position',new T.BufferAttribute(vertices,3))
  solid.setIndex(new T.BufferAttribute(indices,1))
  const geometry = solid.toNonIndexed()
  geometry.computeVertexNormals()
  return {geometry,volume: positive(volume,'实体体积'),colliders: () => cells.map(c => R.ColliderDesc.convexMesh(c.vertices,c.indices))}
}

function plate({outline, holes = [], depth}) {
  const half = positive(Math.fround(positive(depth,'板厚')/2),'板半厚')
  const rings = contours(outline,holes), points = rings.flat()
  const faces = triangulate(rings,points)
  const cells = convexCells(faces,points).map(cell => convexPrism(cell.map(i=>points[i]),half))
  const volume = rings.reduce((sum,ring) => sum+twiceArea(ring),0)*half
  return extruded(prism(points,half,faces,rings),cells,volume)
}

import {makeTurned} from './turned.mjs'

export function makeShape(shape) {
  switch (shape?.type) {
    case 'turned':return makeTurned(shape)
    case 'box': {
      requireShape(Array.isArray(shape.size) && shape.size.length === 3, '方块须有长、高、厚')
      const [x,y,z] = shape.size.map(d => positive(d,'方块边长'))
      // Keep all face vertices in the same hull solver used by plates.
      // The native cuboid vs polygon manifold clips the latter to 4 vertices.
      const q=convexPrism([[-x,-y],[x,-y],[x,y],[-x,y]].map(([a,b])=>new T.Vector2(a/2,b/2)),z/2)
      return {geometry: new T.BoxGeometry(x,y,z), volume: positive(x*y*z,'实体体积'),
        colliders: () => [R.ColliderDesc.convexMesh(q.vertices,q.indices)]}
    }
    case 'ball': {
      const r = positive(shape.radius,'球半径')
      return {geometry: new T.SphereGeometry(r,64,32), volume: positive(4*Math.PI*r**3/3,'实体体积'),
        colliders: () => [R.ColliderDesc.ball(r)]}
    }
    case 'cylinder': {
      const r = positive(shape.radius,'圆柱半径'), half = positive(Math.fround(positive(shape.depth,'圆柱厚度')/2),'圆柱半厚')
      // A single inscribed 224-gon avoids a spurious axial contact between
      // tangent native cylinders. Its 1.607° turns stay above the fold threshold.
      const ring = Array.from({length:224},(_,i)=>{
        const a = i*Math.PI*2/224
        return new T.Vector2(Math.fround(r*Math.cos(a)),Math.fround(r*Math.sin(a)))
      })
      const mesh = convexPrism(ring,half)
      return extruded(mesh,[mesh],twiceArea(ring)*half)
    }
    case 'plate': return plate(shape)
    default: throw new RangeError('形体类型无效')
  }
}
