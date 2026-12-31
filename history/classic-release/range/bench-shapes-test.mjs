import assert from 'node:assert/strict'
import * as T from 'three'
import R from '@dimforge/rapier3d-compat/rapier.es.js'
import {profile} from './plates.mjs'
import {looseShape} from './bench-shapes.mjs'

await R.init()
const v=(...a)=>new T.Vector3(...a),one=v(1,1,1)
const box=new T.BoxGeometry(.12,.12,.12)
const panel=profile({points:[[-1,-1],[1,-1],[1,1],[-1,1]],holes:[[0,0,.5]]}).rotateX(-Math.PI/2)
const shapes=(g,s=one)=>looseShape(R,g,s)
const near=(a,b,e=.006)=>assert.ok(Math.abs(a-b)<e,`${a} expected ${b} ±${e}`)
function drop(test,table=true){
 const world=new R.World(v(0,-28))
 world.timestep=1/240
 if(table)world.createCollider(R.ColliderDesc.cuboid(6,.15,6).setTranslation(0,-.15,0))
 function free(g,x,y){
  const b=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x,y,0).setCcdEnabled(true).setSoftCcdPrediction(.04))
  for(const desc of shapes(g))world.createCollider(desc,b)
  return b
 }
 try{
  test(free,world,n=>{for(let i=0;i<n;i++)world.step()})
 }finally{world.free()}
}

// Weld non-indexed islands separately; the gap between them stays empty.
const pair=new T.BufferGeometry()
const planks=[-1,1].map(x=>new T.BoxGeometry(1,.2,.5).translate(x,0,0).toNonIndexed().attributes.position.array)
pair.setAttribute('position',new T.Float32BufferAttribute([...planks[0],...planks[1]],3))
const shifted=shapes(pair,v(.5,2,1))
assert.equal(shifted.length,2)
for(const [i,d] of shifted.entries()){
 assert.ok(d.shape instanceof R.ConvexPolyhedron)
 const bounds=new T.Box3().setFromArray(d.shape.vertices)
 near(bounds.getCenter(v()).x,i-.5)
 near(bounds.getSize(v()).y,.4)
}
shifted[0].setTranslation(0,2,0)
const again=shapes(pair,v(.5,2,1))
assert.equal(again[0].shape,shifted[0].shape)
assert.equal(again[0].translation.y,0)
pair.translate(2,0,0)
assert.notEqual(shapes(pair,v(.5,2,1))[0].shape,again[0].shape)

// Two moving boxes must stack, even on the original triangle table.
drop((free,w,step)=>{
 w.createCollider(R.ColliderDesc.trimesh(Float32Array.of(-3,0,3,3,0,3,-3,0,-3,3,0,-3),Uint32Array.of(0,1,2,2,1,3),R.TriMeshFlags.FIX_INTERNAL_EDGES))
 const first=free(box,0,.7),second=free(box,0,1.4)
 step(250)
 near(first.translation().y,.06)
 near(second.translation().y,.18)
},false)

// A loose board supports a loose item while an identical item falls through
// its opening. Check the same experiment against an attached triangle mesh.
assert.ok(shapes(panel).every(d=>d.shape instanceof R.ConvexPolyhedron))
for(const loose of [true,false])drop((free,w,step)=>{
 const h=loose?.0425:.55
 if(loose){
  const b=free(panel,0,1)
  step(180)
  near(b.translation().y,h)
 }else{
  const p=panel.attributes.position
  w.createCollider(R.ColliderDesc.trimesh(p.array,Uint32Array.from({length:p.count},(_,i)=>i),R.TriMeshFlags.FIX_INTERNAL_EDGES).setTranslation(0,h,0))
 }
 const through=free(box,0,2),onRim=free(box,.75,2)
 step(240)
 near(through.translation().y,.06)
 near(onRim.translation().y,h+.0425+.06)
})
drop((free,w,step)=>{
 const a=free(panel,0,1),b=free(panel,0,2.2)
 step(260)
 near(b.translation().y-a.translation().y,.085)
})

// A curved concave shell keeps the original open centre and exterior.
const hoop=new T.TorusGeometry(.4,.1,12,48).rotateX(-Math.PI/2)
assert.ok(shapes(hoop).length>1&&shapes(hoop).every(d=>d.shape instanceof R.TriMesh))
drop((free,w,step)=>{
 const ring=free(hoop,0,.7),cube=free(box,0,1.4)
 step(200)
 near(ring.translation().y,.1)
 near(cube.translation().y,.06)
})
// An uncapped shell has real rim edges. A speculative contact at those
// edges must stop the shell even when one step exceeds the plate thickness.
const sleeve=n=>new T.CylinderGeometry(.153,.158,.021,n,2,true).rotateX(Math.PI/2)
const simple=sleeve(24),dense=sleeve(36)
assert.equal(shapes(simple).length,1)
// Batching preserves winding, holes, and every triangle even when the
// requested resolution would otherwise generate hundreds of colliders.
function triangles(vertices,indices){
 const out=[]
 for(let j=0;j<indices.length;j+=3){
  const corners=[]
  for(let k=j;k<j+3;k++)for(let a=0;a<3;a++)corners.push(Math.round(vertices[indices[k]*3+a]*1e6))
  out.push(corners.join())
 }
 return out
}
for(const geo of [dense,sleeve(640),hoop]){
 const patches=shapes(geo)
 assert.ok(patches.length>1&&patches.length<=16)
 const source=triangles(geo.attributes.position.array,geo.index.array)
 const actual=patches.flatMap(({shape})=>triangles(shape.vertices,shape.indices))
 assert.deepEqual(actual.sort(),source.sort())
}
const thin=profile({points:[[-1,-1],[1,-1],[1,1],[-1,1]],holes:[[.61,.61,.091]]}).scale(1,1,.1)
for(const shell of [simple,dense])for(const i of [0,1,2,5,9,14])drop((free,w,step)=>{
 const p=thin.attributes.position
 w.createCollider(R.ColliderDesc.trimesh(p.array,Uint32Array.from({length:p.count},(_,j)=>j)))
 const q=new T.Quaternion().setFromEuler(new T.Euler((i%3)*.108,i/26,i/5))
 const b=w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(.004*i,.01,.48+i*.0037)
  .setRotation(q).setLinvel(.049,0,-16).setSoftCcdPrediction(.04)
  .setAdditionalMassProperties(.1,v(),v(.003,.003,.003),new T.Quaternion()))
 for(const d of shapes(shell))w.createCollider(d.setMass(0),b)
 step(18)
 assert.ok(b.translation().z>0,'an open rim passed through the solid part of the plate')
},false)
console.log('Detached geometry: islands, scale/cache, table, stacking, holes, patch parity and thin rims passed.')
