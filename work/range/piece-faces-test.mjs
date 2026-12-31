import * as T from 'three'
import R from '../physics/rapier.mjs'
import assert from 'node:assert/strict'
import {looseFaces,faces,meshDesc} from './faces.mjs'
import {makeKit} from './mesh-fixture.mjs'
import {collection,models,KAR,COLT} from './catalog.mjs'
import {clipDisplay} from './classic-section.mjs'
import {shapes} from './dimensions.mjs'
await R.init()
const v=(...x)=>new T.Vector3(...x)
const world=new R.World(v()),profiles=[]
try{
 for(const id of [0,1,2,3]){
  const k=makeKit(id),{token,spent,rounds,counterPose}=k.inside
  const round=faces(rounds[0])
  assert.deepEqual(round.positions,faces(token).positions,'same shape before and after lifting')
  const box=round.box.getSize(v())
  profiles.push(box.x/box.y)
  if(id===COLT){
   const {w,d}=shapes(id).box
   const span=faces(k.handle).box.getSize(v()).x
   const bounds=faces(rounds[0],new T.Matrix4().makeRotationFromQuaternion(rounds[0].quaternion)).box
   const pitch=k.inside.stockPose(0,-1).p.y-k.inside.stockPose(1,-1).p.y
   console.log('M1911 relative size',box.x/span,'side coverage',bounds.getSize(v()).x/w,'row pitch',pitch/box.y)
   assert.ok(box.x/span>.145&&box.x/span<.19,'cartridge in proportion to slide')
   for(const gap of [w/2+bounds.min.x,w/2-bounds.max.x])
    assert.ok(gap>0&&gap<w*.075,'loaded rounds centred inside both edges of the sloping magazine')
   assert.ok(box.z<d&&box.z>d*.8,'round fits inside the magazine in top view')
   assert.ok(pitch>=box.y-1e-6&&pitch<box.y*1.03,'no overlapping or floating rows in side view')
  }else{
   const stock=k.mag.children[0],tray=faces(stock).box.translate(stock.position)
   // The fixed box now uses four separate walls. Measure the full envelope.
   if(id===KAR)for(const m of k.mag.children.slice(1)){
    if(m.userData.bench!==k.basePlate)tray.union(faces(m).box.translate(m.position))
   }
   const capacity=models[id].caps[0],size=tray.getSize(v())
   const rows=rounds.slice(0,capacity).map((_,i)=>k.inside.stockPose(i,-1,capacity,v(),new T.Quaternion()).p)
   // A6 is now a separate assembly on the body. Measure its actual upper
   // face in the tray coordinate system used for the row positions below.
   const foot=id===KAR?k.body.children.find(o=>o.userData.bench===k.basePlate):
    k.mag.children.find(o=>o.position.y<stock.position.y&&faces(o).box.getSize(v()).x>size.x)
   k.root.updateMatrixWorld(true)
   const bottom=faces(foot,k.mag.matrixWorld.clone().invert().multiply(foot.matrixWorld)).box.max.y
   console.log(models[id].name,'side coverage',box.x/size.x,'floor clearance',rows.at(-1).y+round.box.min.y-bottom)
   for(const gap of [round.box.min.x-tray.min.x,tray.max.x-round.box.max.x])
    assert.ok(gap>0&&gap<size.x*.12,'no wide empty margins either side of a loaded round')
   assert.ok(rows.at(-1).y+round.box.min.y>bottom,'last round clear of the floorplate')
   for(const [i,p] of rows.entries()){
    assert.ok(Math.abs(p.z)+box.z/2<size.z/2,'rows inside side walls')
    if(i)assert.ok(Math.abs(p.distanceTo(rows[i-1])-box.y)<1e-5,'adjacent rows touch across the two columns')
    if(i>=2)assert.ok(p.distanceTo(rows[i-2])>=box.y-1e-6,'no overlap in either column')
   }
   for(let n=capacity;n>1;n--){
    for(let i=1;i<n;i++){
     const end=k.inside.stockPose(i,0,n).p
     const next=k.inside.stockPose(i-1,-1,n-1).p
     assert.ok(end.distanceTo(next)<1e-6,'remaining rounds must not jump on transfer')
    }
   }
   for(let step=0;step<=16;step++){
    const at=i=>k.inside.stockPose(i,step/16-1,capacity).p
    assert.ok(at(0).distanceTo(at(1))>=box.y-1e-6,'top two rows do not cross')
    assert.ok(Math.abs(at(1).distanceTo(at(2))-box.y)<1e-6,'moving rows stay in contact')
   }
   if(id===KAR){
    const clip=clipDisplay(k)
    clip.display({strip:0,stripCount:0},0,capacity)
    const stack=clip.children.filter(o=>o.getObjectByName('jacket'))
    assert.equal(stack.length,capacity)
    assert.ok(Math.abs(stack[1].position.y-stack[0].position.y-box.y)<1e-6,'clip pitch matches its full round')
    clip.display({strip:0,stripCount:0},capacity-1,capacity)
    assert.equal(stack.filter(o=>o.visible).length,1)
   }
  }
  assert.ok(token.getObjectByName('jacket')&&!spent.getObjectByName('jacket'))
  for(const part of spent.children)assert.equal(part.geometry,token.getObjectByName(part.name).geometry)
  const c={x:1,z:0,turn:.37}
  assert.deepEqual(counterPose(c),counterPose({...c,used:true}),'no jump on case change')
  assert.equal(!!token.getObjectByName('neck'),id===2)
  for(const node of [k.mag,k.inside.rounds[0],k.inside.spent,k.inside.token,new T.Mesh(new T.IcosahedronGeometry(1))]){
   const parts=looseFaces(node)
   let worst=0,facesUsed=0
   for(const {name,positions,indices} of parts){
    const open=name==='openTray'
    const c=world.createCollider(open?meshDesc(R,{positions,indices}):R.ColliderDesc.convexMesh(positions,indices))
    if(open){
     assert.equal(c.shapeType(),R.ShapeType.TriMesh)
     assert.deepEqual(c.indices(),indices)
     for(const s of [-1,1]){
      assert.ok(c.castRay(new R.Ray(v(0,s*4,0),v(0,-s,0)),8,false)<0,'tray wall must have two open ends')
      assert.ok(c.castRay(new R.Ray(v(0,0,s),v(0,0,-s)),2,false)>0,'tray side wall must remain solid')
     }
    }else assert.ok(c.volume()>0&&Number.isFinite(c.volume()))
    const points=Array.from({length:positions.length/3},(_,i)=>v().fromArray(positions,i*3))
    for(let j=0;j<indices.length;j+=3){
     const a=points[indices[j]],b=points[indices[j+1]],d=points[indices[j+2]]
     const n=v().crossVectors(b.clone().sub(a),d.clone().sub(a)).normalize()
     if(!open)for(const p of points)worst=Math.max(worst,p.dot(n)-a.dot(n))
     facesUsed++
    }
    // All retained vertex positions must be on the actual Rapier polyhedron.
    const p=c.vertices()
    assert.equal(p.length,positions.length)
    for(let j=0;j<p.length;j++)assert.equal(p[j],positions[j])
    world.removeCollider(c,false)
   }
   console.log({id,parts:parts.length,facesUsed,source:faces(node).indices.length/3,worst})
   assert.ok(worst<.000001)
  }
 }
 assert.ok(profiles[2]>profiles[0]&&profiles[0]>profiles[1])
 assert.ok(Math.abs(profiles[1]-profiles[3])<1e-5,'both .45 models keep the same proportions')
 for(const [slot,{base,code,caps}] of collection.entries()){
  if(slot===KAR)continue // independent wall meshes, covered above
  const k=makeKit(base,slot),[skin]=looseFaces(k.mag)
  assert.equal(skin.name,'openTray',code)
  const wall=world.createCollider(meshDesc(R,skin))
  assert.deepEqual(wall.vertices(),skin.positions,code)
  assert.deepEqual(wall.indices(),skin.indices,code)
  assert.ok(wall.castRay(new R.Ray(v(0,4,0),v(0,-1,0)),8,false)<0,code+' clear opening')
  const pieces=looseFaces(k.inside.rounds[0]).map(p=>new R.ConvexPolyhedron(p.positions,p.indices))
  const row=(i,lift,count)=>k.inside.stockPose(i,lift,count,v(),new T.Quaternion())
  for(let i=0;i<caps[0];i++){
   const {p,q}=row(i,-1,caps[0])
   for(const part of pieces){
    const hit=wall.contactShape(part,p,q,0)
    assert.ok(!hit||hit.distance>=-1e-6,code+' wall intersects row '+i)
   }
  }
  for(let n=caps[0];n>1;n--)for(let i=1;i<n;i++)
   assert.ok(row(i,0,n).p.distanceTo(row(i-1,-1,n-1).p)<1e-6,code+' row jumps on transfer')
  world.removeCollider(wall,false)
 }
}finally{world.free()}
