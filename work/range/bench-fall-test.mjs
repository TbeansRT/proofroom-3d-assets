import assert from 'node:assert/strict'
import * as T from 'three'
import R from '../physics/rapier.mjs'
import {makeKit,prepare} from './mesh-fixture.mjs'
import {def} from './sections.mjs'
import {mount} from './motion.mjs'
import {properties} from './materials.mjs'
import {clipDisplay} from './classic-section.mjs'
import {worktable} from './worktable.mjs'
import {shapes} from './dimensions.mjs'
import {collection} from './catalog.mjs'
import {faces,meshDesc} from './faces.mjs'
import {gravity,metre,scaleWorld} from './connections.mjs'
import {weigh,sheetDensity} from './island.mjs'

await R.init()
const v=(...p)=>new T.Vector3(...p),noop=()=>{}
let n=0
// Isolate each piece on the same table. Unlike a full assembly, an otherwise
// empty bench does not obstruct the path of a part held inside a cover.
for(const [slot,{base:id,code}] of collection.entries()){
 const kit=makeKit(id,slot),scene=new T.Scene(),cam=new T.OrthographicCamera(-6,6,4,-4,.1,99)
 const items=def(slot).items,m=mount(id,undefined,code,kit.jointSpace),mats=items.map(properties)
 m.surfaces(mats,items.map(()=>0),items)
 prepare(kit,items,m.sample())
 kit.spare=id===2?clipDisplay(kit):kit.mag.clone()
 kit.root.add(kit.spare);kit.box=shapes(id).box
 scene.add(kit.root);cam.position.set(0,0,12);cam.lookAt(0,0,0);cam.updateMatrixWorld()
 const world=scaleWorld(new R.World(v(0,-gravity/metre))),floor=id===3?-7.31:id===1?-5.55:-4.25
 world.timestep=1/240
 const body=world.createRigidBody(R.RigidBodyDesc.fixed())
 const table=world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(0,floor-.15,0))
 world.createCollider(R.ColliderDesc.cuboid(50,.15,50).setCollisionGroups(0x00200018),table)
 // Keep the mass reference out of this empty test world. Each source
 // collider covers exactly the faces carried by one workpiece or row.
 const reference=scaleWorld(new R.World(v())),parts=[]
 const stock=kit.inside.rounds.filter(o=>o.visible)
 let subject
 const t=worktable({R,world,body,kit,id,code,scene,cam,floor,parts:key=>parts.filter(p=>!key||p.key===key),
  material:s=>mats[s.index],available:s=>s.key===subject,leave:()=>stock.length,join:()=>true,changed:noop,notify:noop,sound:noop})
 function add(key,index,meshes,row){
  const data=faces(kit.root,new T.Matrix4(),m=>meshes.has(m))
  const c=reference.createCollider(meshDesc(R,data))
  parts.push({key,index,c,row})
 }
 for(const [key,s] of t.list)add(key,s.index,new Set(s.loose))
 for(const [row,node] of stock.entries()){
  const meshes=new Set()
  node.traverse(o=>{if(o.isMesh)meshes.add(o)})
  add(t.reg.pack,-1,meshes,row)
 }
 weigh(parts,mats,sheetDensity)
 const step=()=>{t.before();world.step()}
 const problems=[],models=new Set()
 let shapesCount=0
 for(const [key,s] of t.list){
  for(const node of s.meshes){
   assert.ok(!models.has(node),'duplicate mesh '+key)
   models.add(node)
  }
  // The empty-fixture test presents one mount at a time. Its own grouped
  // bodies still use the production solver and the complete stock list.
  subject=key
  t.select(key)
  const e=t.remove(key,true)
  assert.ok(e&&e.b.numColliders()&&e.b.mass()>0,'empty '+key)
  shapesCount+=e.b.numColliders()
  t.sync()
  assert.ok(s.meshes.every(o=>!o.visible),'residual source '+key)
  let contacted=false
  for(let i=0;i<480;i++){
   step()
   if(!contacted&&i%8===0)contacted=t.state().parts.some(p=>p.table)
  }
  // An arched sling can rest entirely above its box centre. Test the
  // lowest transformed vertex of the real piece, not its empty centre.
  t.sync()
  const bounds=new T.Box3()
  for(const piece of [e,...(e.attached??[])])for(const m of piece.mesh.children){
   if(m.visible&&!m.userData.nonSolid)bounds.expandByObject(m,true)
  }
  if(!contacted||!(bounds.min.y>floor-.016))problems.push(key+' fall '+bounds.min.y)
  const save=JSON.parse(JSON.stringify(t.snapshot()))
  if(!save[0].p.every(Number.isFinite))problems.push(key+' position')
  t.fit()
  for(let i=0;i<560&&t.free.has(key);i++)step()
  if(t.free.has(key))problems.push(key+' return')
  // A real loose row or a slide leaving an open guide may stay on the
  // table after the tested subject returns. Check every remaining body
  // before clearing this isolated fixture for its next independent case.
  t.sync()
  for(const piece of t.bodies()){
   const low=new T.Box3().expandByObject(piece.mesh,true).min.y
   if(!piece.b.isValid()||!(piece.b.mass()>0)||!(low>floor-.016))problems.push(piece.key+' left '+low)
  }
  for(const piece of [...t.free.values()])t.discardGroup(piece)
  for(const piece of [...t.bodies()])if(piece.row!=null)t.discardGroup(piece)
  t.unclothe();t.sync()
  n++
 }
 console.log(t.reg.code,t.list.size,'parts',models.size,'meshes',shapesCount,'shapes',problems)
 t.dispose();world.free();reference.free()
 if(problems.length)process.exitCode=1
}
console.log(n,'individual parts checked')
