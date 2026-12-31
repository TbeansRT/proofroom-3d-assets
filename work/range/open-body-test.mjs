import assert from 'node:assert/strict'
import {Raycaster,Vector3} from 'three'
import {makeKit,prepare} from './mesh-fixture.mjs'
import {registerParts} from './bench-parts.mjs'
import {mount} from './motion.mjs'
import {def} from './sections.mjs'
import {shapes,padArc,padTravel} from './dimensions.mjs'

for(const id of [0,1]){
 const kit=makeKit(id),inside=kit.inside,body=inside.modules[0]
 const pose=mount(id).sample(),items=def(id).items,{reach}=shapes(id)
 prepare(kit,items,pose)
 const reg=registerParts(kit,id),key=reg.layer[0]
 const meshes=()=>{
  kit.root.updateMatrixWorld(true)
  const visible=[]
  kit.root.traverseVisible(o=>{if(o.isMesh)visible.push(o)})
  return visible
 }
 const through=x=>{
  const ray=new Raycaster(new Vector3(x,.06,2),new Vector3(0,0,-1))
  return ray.intersectObjects(meshes(),false)[0]?.object
 }
 const damage=items.map(()=>0)
 const sample=(stroke,rock=0)=>inside.sync({...pose,stroke,spring:stroke,rock},{damage,stack:0,lift:-1,showMag:true})
 const core=body.children[0],origin=inside.position(0)
 for(let i=0;i<=32;i++){
  const stroke=i/32
  sample(stroke)
  assert.ok(meshes().includes(core),'missing solid body '+id)
  assert.ok(Math.abs(body.position.x-origin.x-reach*stroke)<1e-7)
  assert.equal(body.scale.x,1)
  const matrix=core.matrixWorld.clone()
  inside.show(true,true)
  assert.ok(meshes().includes(core)&&matrix.equals(core.matrixWorld))
  inside.show(false)
 }
 assert.equal(reg.owners.get(through(id?1.25:2.08)),key)
 assert.equal(kit.window.children.length,0)
 const fixedParts=(id?['E5','E6','E7']:['E4']).flatMap(k=>reg.list.get(k).meshes)
 const fixedFrames=fixedParts.map(o=>o.matrixWorld.clone())
 const {guide,rim,roller}=shapes(id)
 const slip=inside.actors.find(a=>a.node!==body&&reg.groups(a.node).includes(key)).node
 const jacket=(id?['A1','A4','C1']:['A1','A5','A7']).flatMap(k=>reg.list.get(k).meshes)
 for(let i=0;i<=32;i++){
  sample(i/32)
  kit.root.updateMatrixWorld(true)
  for(const z of [-.08,0,.08]){
   const ray=new Raycaster(new Vector3(slip.position.x,0,z),new Vector3(0,-1,0))
   const obstruction=ray.intersectObjects(jacket,false).find(h=>Math.abs(h.point.y-slip.position.y)<roller.radius)
   assert.ok(!obstruction,'roller intersects '+reg.owners.get(obstruction?.object)+' at '+i+'/32')
  }
 }
 for(const [x,y] of id?[[-1.157,-.411]]:[[-.115,-.44],[-.834,-.568],[.664,-.414]]){
  const axis=new Raycaster(new Vector3(x,y,1),new Vector3(0,0,-1))
  assert.equal(axis.intersectObjects(jacket,false).length,0,'blocked transverse shaft')
 }
 const extent=inside.springSet.scale.x
 for(const y of [rim-guide,guide-rim]){
  sample(0,y);meshes()
  assert.ok(inside.springSet.scale.x<extent)
  fixedParts.forEach((o,i)=>assert.ok(o.matrixWorld.equals(fixedFrames[i]),'rigid seat and guides must not stretch'))
  if(id)for(const rod of fixedParts.slice(0,2)){
   const center=rod.getWorldPosition(new Vector3())
   for(const r of [-.022,0,.022]){
    const axis=new Raycaster(new Vector3(-3,center.y+r,center.z),new Vector3(1,0,0))
    assert.equal(axis.intersectObject(body,true).length,0,'moving mesh crossed a fixed guide')
   }
  }
 }
 sample(0)
 assert.notEqual(reg.owners.get(through(id?1.25:2.08)),key)
 if(!id){
  assert.equal(reg.owners.get(through(.55)),'E10')
  assert.equal(reg.owners.get(through(.86)),key)
 }
 for(const hidden of [true,false]){
  items[0].hidden=hidden
  damage[0]=hidden?0:1
  sample(1)
  assert.ok(!meshes().some(m=>reg.owners.get(m)===key))
 }
 damage[0]=0
 sample(1)
 assert.ok(meshes().includes(core))
 const n=id?8:5
 const part=j=>reg.list.get('E'+(n+j)).meshes[0]
 const actor=j=>inside.actors.find(a=>reg.groups(a.node).includes('E'+(n+j)))
 const at=node=>node.getWorldPosition(new Vector3())
 const puller=actor(5),seat=actor(1),link=actor(2)
 assert.ok(puller.keys.includes('puller')&&puller.node!==body)
 const [min,max]=kit.jointSpace.pullBounds
 assert.ok(min<0&&max>0)
 for(const angle of [min,max]){
  const pos=part(5).geometry.attributes.position
  const ys=Array.from({length:pos.count},(_,i)=>pos.getX(i)*Math.sin(angle)+pos.getY(i)*Math.cos(angle)+puller.node.position.y)
  const contact=angle<0?Math.min(...ys):Math.max(...ys)
  assert.ok(Math.abs(contact-(angle<0?.037:.099))<1e-6)
 }
 assert.ok(!actor(3)?.keys.includes('finger'))
 for(const scale of [1,.7,1.4]){
  items[0].size=items[5].size=scale
  const move=f=>inside.sync({...pose,puller:f*max,pad:f*padTravel,lever:f,finger:-f*.18},{damage,stack:0,lift:-1,showMag:true})
  move(0)
  const fixed=at(part(3)),pin=at(part(6)),origin=at(part(1)),start=at(link.node)
  const angle=link.node.rotation.z,len=link.node.scale.x,wire=actor(4).node.scale.x
  const spring=!id&&actor(7).node.scale.x
  move(1)
  const arc=padArc(id,padTravel,scale)
  assert.ok(at(part(3)).distanceTo(fixed)<1e-7)
  assert.ok(at(puller.node).distanceTo(pin)<1e-7&&Math.abs(puller.node.rotation.z-max)<1e-7)
  assert.ok(at(part(1)).sub(origin).distanceTo(new Vector3(arc.dx*reach,arc.dy*reach))<1e-7)
  assert.ok(Math.abs(seat.node.rotation.z-arc.angle)<1e-7)
  assert.equal(link.node.rotation.z,angle)
  assert.equal(link.node.scale.x,len)
  assert.equal(at(link.node).x,start.x)
  assert.notEqual(at(link.node).y,start.y)
  assert.notEqual(actor(4).node.scale.x,wire)
  if(!id)assert.notEqual(actor(7).node.scale.x,spring)
 }
}
console.log('STEN and M3 solid body, window, cutaway and wear passed')
