import assert from 'node:assert/strict'
import * as T from 'three'
import R from '../physics/rapier.mjs'
import {mount,SLIDE} from './motion.mjs'
import {def} from './sections.mjs'
import {properties} from './materials.mjs'
import {shapes} from './dimensions.mjs'
import {KAR,COLT} from './catalog.mjs'
import {registerParts} from './bench-parts.mjs'
import {makeKit,prepare} from './mesh-fixture.mjs'
import {clipDisplay} from './classic-section.mjs'
import {faces} from './faces.mjs'
import {plateContacts} from './plates.mjs'

await R.init()
const z=new T.Vector3()
function trial(id,run,draw=false){
 const kit=makeKit(id),m=mount(id),items=def(id).items
 const {reach,half}=shapes(id),x=kit.inside.position(0).x+reach-half-.337
 if(draw)items.push({size:1,depth:1,pos:[x,0,0],holes:[],points:[[-.035,-.09],[.035,-.09],[.035,.09],[-.035,.09]]})
 const mats=items.map(properties),wear=items.map(()=>0)
 m.surfaces(mats,wear,items)
 prepare(kit,items,m.sample())
 kit.spare=id===KAR?clipDisplay(kit):kit.mag.clone()
 const reg=registerParts(kit,id),board=kit.inside.modules[7],skins=[]
 if(board){board.updateMatrix();skins.push({index:7,data:faces(board,board.matrix)})}
 let plates
 // Intentionally retain the original list of boards across rebuilds.
 function set(...off){
  plates?.dispose()
  const absent=k=>off.includes(k)
  kit.benchOff=o=>absent(reg.owners.get(o))
  m.assembly=reg.assembly(absent)
  for(const actor of kit.inside.actors){
   const {node,stretch}=actor
   actor.data=faces(node,stretch?new T.Matrix4().makeScale(1,node.scale.y,node.scale.z):undefined,o=>!kit.benchOff(o))
  }
  plates=plateContacts(R,kit,id,skins,mats,wear,()=>{})
  m.plates=plates
  return plates
 }
 function tick(n=96,g=z){
  let impact=0
  while(n-->0){m.advance(z,z,z,g);impact=Math.max(impact,m.sample().impact)}
  return {...m.sample(),impact}
 }
 try{run({m,reg,set,tick,kit});assert.ok(wear.every(w=>w===0))}
 finally{plates?.dispose()}
}
for(const id of [0,1,KAR,COLT]){
 trial(id,({m,set,tick,reg})=>{
  const full=set()
  m.hold(SLIDE,1)
  assert.ok(tick().stroke>.25)
  assert.equal(full.metrics.hit.index,7)
  const removed=set(reg.layer[7])
  const free=tick()
  assert.ok(free.stroke<.01)
  assert.equal(removed.metrics.hit,null)
  const bare=set(...reg.list.keys())
  m.release();m.pressed=true
  assert.equal(tick().stroke,free.stroke)
  assert.equal(bare.metrics.hit,null)
  assert.equal(m.sample().faceWear,0)
  set(reg.layer[7])
  if(id===KAR)m.hold(SLIDE,-1)
  assert.equal(tick(160).stroke,1)
 },true)
 trial(id,({m,set,tick,reg})=>{
  set(reg.keys.handle)
  m.hold(0,1)
  assert.equal(tick().stroke,1)
  m.release()
  set()
  m.hold(0,1);assert.ok(tick().stroke<.01);m.release()
  if(id===KAR){m.hold(0,-1);tick();m.release()}
  tick()
  assert.ok(m.supported)
  set(reg.layer[5])
  assert.equal(m.pressed,false)
  assert.ok(tick().impact>0,'removing the control frees its local contact')
 })
 if(id===KAR)continue
 trial(id,({m,set,tick,reg})=>{
  const g=id?new T.Vector3(0,-28):new T.Vector3(0,0,-28)
  const full=set()
  assert.ok(Math.abs(full.gap(tick(90,g)))<.001&&!m.separated)
  set(reg.layer[1]);assert.ok(m.separated)
  const removed=set(reg.keys.release)
  m.releasePad=true
  const free=tick(120,g)
  assert.ok(m.separated&&free.tab===0&&!m.buttonHit)
  assert.equal(removed.gap(free),undefined)
  const spare=set(reg.layer[6])
  assert.equal(spare.gap(free),undefined)
  assert.ok(Number.isFinite(spare.gap(free,{x:0,d:0})))
  assert.ok(tick().tab>.95)
 })
 trial(id,({m,set,tick,reg})=>{
  const {springs}=reg
  assert.equal(springs.length,id===1?2:1)
  for(const k of springs)assert.ok(reg.list.get(k).loose.length)
  set(...springs)
  assert.equal(m.assembly.spring,0)
  m.hold(SLIDE,.36);const x=tick(230).stroke;m.release()
  assert.ok(x<.8&&Math.abs(tick(190).stroke-x)<1e-5)
  if(id===1){
   set(springs[0])
   assert.equal(m.assembly.spring,.5)
   assert.ok(tick(1).speed>0)
  }
  set();assert.equal(tick(130).stroke,1)
 })
}
trial(1,({m,set,tick,reg})=>{
 set();m.closed=true;assert.ok(tick().lid>.95)
 set(reg.keys.cover);assert.equal(tick().lid,0)
 set();assert.ok(tick().lid>.95)
})
trial(KAR,({m,set,tick,reg})=>{
 set(reg.keys.clip)
 m.classic.inventory(true,0,5);m.classic.start(0)
 m.hold(0,1);tick();m.release();m.hold(5,1)
 assert.equal(tick().strip,0);assert.ok(!m.classic.take())
 set();assert.ok(tick().strip>.9&&m.classic.take())
})
trial(COLT,({m,set,tick,reg})=>{
 m.classic.inventory(true,0,7)
 set();m.hold(0,1);tick();m.release();assert.ok(tick().catch)
 set(reg.keys.stop,reg.keys.hammer)
 assert.equal(tick().stroke,1)
 m.pressed=true;assert.equal(tick().impact,0)
 m.pressed=false;set(reg.follow)
 m.hold(0,1);tick();m.release();assert.equal(tick().stroke,1)
 m.pressed=true;assert.ok(tick().impact>0)
})
console.log('Four props: remove/refit, board, motion, control, spare, springs and local contacts passed.')
