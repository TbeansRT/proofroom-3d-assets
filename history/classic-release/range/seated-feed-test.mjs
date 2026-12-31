import assert from 'node:assert/strict'
import R from '@dimforge/rapier3d-compat/rapier.es.js'
import {Vector3} from 'three'
import {makeKit,prepare} from './mesh-fixture.mjs'
import {plateContacts} from './plates.mjs'
import {properties} from './materials.mjs'
import {mount} from './motion.mjs'
import {tickets} from './tickets.mjs'

await R.init()
const zero=new Vector3(),gravity=new Vector3(0,-28,0)
for(const id of [1,0]){
 const kit=makeKit(id),items=kit.inside.layout.items,mat=items.map(properties),wear=items.map(()=>0)
 const m=mount(id),stock=id?30:32
 m.surfaces(mat,wear,items)
 prepare(kit,items,m.sample())
 const plates=plateContacts(R,kit,id,[],mat,wear,()=>{})
 const bank=tickets(kit.inside.arena(),stock)
 m.plates=plates
 let hits=0,frame=0
 function step(delta=zero){
  plates.contents(bank.view())
  m.advance(zero,delta,zero,gravity)
  const s=m.sample()
  frame++
  assert.ok(!m.separated,'tray lost inside housing, model '+id+' frame '+frame+' depth '+s.seat)
  const w=m.bounds.walls(s.seat,s.sway,s.twist)
  const [lo,hi]=w.across?.(s.lateral)??[w.z0,w.z1]
  assert.ok(lo<=s.cross&&s.cross<=hi&&w.x0<=s.lateral&&s.lateral<=w.x1)
  bank.tick(s,true,plates,m)
  if(bank.hitNow&&bank.score()){m.shoot();hits++}
 }
 const run=n=>{while(n-->0)step()}
 try{
  if(id){
   // A firm insertion brings the control and the guide into contact together.
   m.enter(m.socket.mouth-.005,-5)
   m.hold(1,-.35)
   run(80);m.release()
  }else{
   // Same failure on the side-mounted tray under changing base motion.
   for(let j=0;j<64;j++)step(j%4?zero:new Vector3(2*Math.sin(j*.13),7*Math.cos(j*.7),11*Math.sin(j*.4)))
  }
  run(70)
  assert.equal(bank.ammo,stock)
  m.hold(0,1);run(75);m.release();run(82)
  assert.ok(bank.view().counter&&!bank.view().counter.pushed)
  m.pressed=true;run(105);m.pressed=false;run(96)
  assert.ok(hits>=2,'seated stock must be available for successive cycles')
  assert.equal(bank.ammo,stock-hits)
  m.releasePad=true;m.hold(1,1.3)
  for(let i=0;i<120&&!m.separated;i++)m.advance(zero,zero,zero,gravity)
  assert.ok(m.separated&&m.sample().seat>m.socket.mouth,'real withdrawal must still clear the guide')
  console.log('PASS seated, fed and removed',id,hits)
 }finally{plates.dispose()}
}
