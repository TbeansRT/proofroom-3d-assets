// node work/mechanics/tests/turned.mjs
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import * as T from 'three'
import R from '../native/solver.mjs'
import {makeTurned} from '../turned.mjs'

const hash=f=>createHash('sha256').update(readFileSync(new URL(f,import.meta.url))).digest('hex')
const start=()=>['../turned.mjs','../native/solver.mjs','./turned.mjs'].map(hash)
const source=start()
await R.init()

// Exact integration of the polynomial cross sections by three-point Gauss
// quadrature. The regular polygon is inscribed in the specified radius.
function reference({profile,segments=48},density) {
  const angle=2*Math.PI/segments, g=Math.sqrt(3/5)
  let mass=0,mx=0,jx=0,jy=0
  for(let i=1;i<profile.length;i++){
    const [x0,r0]=profile[i-1], [x1,r1]=profile[i]
    for(const [node,weight] of [[-g,5/9],[0,8/9],[g,5/9]]){
      const t=(1+node)/2, x=x0+(x1-x0)*t, r=r0+(r1-r0)*t
      const area=segments*Math.sin(angle)*r*r/2
      const dm=area*density*(x1-x0)*weight/2
      const polar=dm*r*r*(2+Math.cos(angle))/6
      mass+=dm
      mx+=x*dm
      jx+=polar
      jy+=x*x*dm+polar/2
    }
  }
  jy-=mx*mx/mass
  return {mass,center:mx/mass,inertia:[jx,0,0,jy,0,jy]}
}

function checkSurface(mesh){
  const p=mesh.attributes.position,edges=new Map(),vertices=new Set()
  let volume=0
  for(let i=0;i<p.count;i+=3){
    const points=[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(p,i+k))
    const [a,b,c]=points
    assert.ok(new T.Triangle(a,b,c).getArea()>0)
    volume+=a.dot(b.clone().cross(c))/6
    for(let j=0;j<3;j++){
      const x=points[j].toArray().join(),y=points[(j+1)%3].toArray().join()
      vertices.add(x)
      assert.ok(!edges.has(x+'|'+y))
      edges.set(x+'|'+y,y+'|'+x)
    }
  }
  for(const reverse of edges.values())assert.ok(edges.has(reverse))
  return {volume,vertices}
}

const near=(x,y,tol)=>assert.ok(Math.abs(x-y)<=tol,`${x} vs ${y} within ${tol}`)
const examples=[
  ['step shaft',5,[[-.42,.1],[-.28,.1],[-.25,.205],[-.17,.205],[-.13,.1],[.2,.1],[.24,.19],[.28,.19],[.32,.1],[.36,.1]]],
  ['plumb bob',1,[[-.21,.1],[-.1,.21],[.09,.21],[.29,0]]],
  ['cone',1,[[-.21,.1],[.29,0]],24],
  ['parallel shaft',1,[[-.42,.12],[-.02,.12],[.36,.12]]],
  ['neck',2,[[-.21,.18],[0,.1],[.29,.21]],31],
  ['shallow crown',2,[[-.21,.1],[0,.1005],[.29,.1]]],
  ['faceted taper',1,[[-.42,.1],[.36,.2]],8],
  ['three faces',1,[[-.21,.15],[.29,.1]],3]
]
const records=[]
for(const [name,count,profile,segments] of examples){
  const spec={type:'turned',profile,segments},before=structuredClone(spec)
  const density=410,ref=reference(spec,density),s=makeTurned(spec)
  const world=new R.World({x:0,y:0,z:0})
  try{
    const b=world.createRigidBody(R.RigidBodyDesc.dynamic())
    const cells=s.colliders(),fresh=s.colliders()
    assert.equal(cells.length,count)
    assert.ok(cells.every((d,i)=>d!==fresh[i]))
    const rendered=checkSurface(s.geometry),vertices=new Set()
    let colliderVolume=0
    for(const d of cells){
      const c=world.createCollider(d.setDensity(density),b)
      const mesh=new T.BufferGeometry()
      mesh.setAttribute('position',new T.BufferAttribute(c.vertices(),3))
      mesh.setIndex(new T.BufferAttribute(c.indices(),1))
      const triangles=mesh.toNonIndexed()
      const actual=checkSurface(triangles)
      for(const v of actual.vertices)vertices.add(v)
      assert.ok(actual.volume>0)
      colliderVolume+=actual.volume
      triangles.dispose()
      mesh.dispose()
    }
    assert.deepEqual(vertices,rendered.vertices)
    assert.deepEqual(spec,before)
    const com=b.localCom(),inertia=[...b.effectiveAngularInertia().elements]
    near(s.volume,rendered.volume,s.volume*1e-10)
    near(s.volume,colliderVolume,s.volume*5e-7)
    near(s.volume*density,ref.mass,ref.mass*5e-7)
    near(b.mass(),ref.mass,ref.mass*2e-5)
    near(com.x,ref.center,1e-6)
    near(Math.hypot(com.y,com.z),0,1e-6)
    ref.inertia.forEach((x,i)=>near(inertia[i],x,Math.max(...ref.inertia)*2e-5))
    b.applyTorqueImpulse({x:ref.inertia[0],y:-ref.inertia[3],z:ref.inertia[5]},true)
    const w=b.angvel()
    near(Math.hypot(w.x-1,w.y+1,w.z-1),0,1e-4)
    records.push({name,count,volume:s.volume,colliderVolume,reference:ref,mass:b.mass(),com,inertia,omega:w})
  }finally{
    world.free()
    s.geometry.dispose()
  }
}
const invalid=[null,[],[[0,.1]],[[0,.1],[0,.2]],[[1,.2],[0,.1]],[[0,0],[1,.1]],
  [[0,.1],[.5,0],[1,.1]],[[0,.1],[1,-.2]],[[0,.1],[1,-1e-50]],[[0,.1],[1,NaN]],
  [[0,.1],[1,'1']],[[0,.1],[1,1,1]],[[0,.1],[Infinity,1]],[[0,.1],[1,null]],
  [[1,.1],[1+1e-12,.1]],[[0,.1],[.001,.2]],[[0,1e-9],[.1,1e-9]]]
for(const profile of invalid)assert.throws(()=>makeTurned({profile}),RangeError)
const badSegments=[2,3.1,'48',NaN,Infinity,240]
for(const segments of badSegments)assert.throws(()=>makeTurned({profile:examples[3][2],segments}),RangeError)
assert.deepEqual(source,start())
console.log(JSON.stringify({source,records,rejected:invalid.length+badSegments.length},null,2))
