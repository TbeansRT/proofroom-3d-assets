import assert from 'node:assert/strict'
import {mount} from './motion.mjs'
import {properties} from './materials.mjs'
const zero={x:0,y:0,z:0},down={x:0,y:-28,z:0}
const blank=()=>Array.from({length:7},()=>({size:1,depth:1,pos:[0,0,0]}))
function sample(id,change,kind){
 const m=mount(id),a=blank()
 change(a)
 m.surfaces(a.map(properties),Array(7).fill(0),a)
 const values=[]
 for(let i=0;i<600;i++){
  if(kind==='seat'&&(i===1||i===300))m.hold(1,i===1?-1:1)
  if(kind==='trigger')m.pressed=i>299
  const dir=i===0?-9:i===300?9:0
  const impulse=kind==='seat'?zero:{x:dir,y:dir,z:-dir}
  // Test angular clearance without also driving the now-free tray axially.
  const excitation=kind==='sway'||kind==='twist'?{...impulse,[id?'y':'z']:0}:impulse
  m.advance(impulse,excitation,zero,kind==='slide'?down:zero)
  const p=m.sample()
  assert.ok(Object.values(p).every(Number.isFinite))
  values.push(p[kind==='slide'?'rock':kind==='trigger'?'finger':kind])
 }
 return Math.max(...values)-Math.min(...values)
}
for(const id of [0,1]){
 for(const [name,i,property] of [['slide',0,'size'],['sway',6,'size'],['twist',6,'depth'],['seat',6,'size'],['trigger',5,'size']]){
  // Compare only sizes that fit both mouths. Non-fitting shapes can leave the guide.
  const travel=(name==='seat'?[.99,1,1.005]:[.85,1,1.15]).map(scale=>sample(id,a=>a[i][property]=scale,name))
  console.log(id,name,travel.map(x=>+x.toFixed(5)))
  if(name==='seat')assert.ok(travel.every(x=>x>1&&x<1.03)&&travel[0]<travel[1]&&travel[1]<travel[2],'the outer band scales with the mesh and withdrawal is free')
  else assert.ok(travel[0]>travel[1]&&travel[1]>travel[2],name+' must follow the drawn profile')
 }
 const centered=sample(id,()=>{},'slide'),offAxis=sample(id,a=>a[0].pos[2]=.012,'slide')
 assert.ok(offAxis<centered)
 const thick=sample(id,a=>a[0].depth=2,'slide')
 assert.equal(thick,0)
 const m=mount(id)
 assert.ok(!('fit' in m))
 const stock=m.socket
 assert.ok(stock.space>0)
 const edge=stock.space
 m.hold(1,0,1)
 for(let i=0;i<120;i++)m.advance(zero,zero,zero,zero)
 assert.ok(Math.abs(m.sample().lateral-edge)<1e-6)
 m.hold(1,0,-1)
 for(let i=0;i<120;i++)m.advance(zero,zero,zero,zero)
 assert.ok(Math.abs(m.sample().lateral+edge)<1e-6)
 m.release()
 const thickTray=blank();thickTray[6].depth=2
 m.surfaces(thickTray.map(properties),Array(7).fill(0),thickTray)
 assert.ok(m.socket.depthSpace<0)
 const wideTray=blank();wideTray[6].size=1.6
 m.surfaces(wideTray.map(properties),Array(7).fill(0),wideTray)
 assert.ok(m.socket.space<0)
 m.surfaces(blank().map(properties),Array(7).fill(0),blank())
 for(let i=0;i<400;i++)m.advance(zero,zero,zero,zero)
 assert.equal(m.sample().sway,0)
 assert.equal(m.sample().twist,0)
 assert.equal(m.sample().rock,0)
 console.log('PASS geometry and zero input',id)
 for(const y of [-28,0,28])for(const dust of [false,true]){
  const sim=mount(id)
  sim.dust=dust
  let events=0
  const advance=n=>{
   while(n--){
    sim.advance(zero,zero,zero,{x:0,y,z:0})
    if(sim.arrived){events++;sim.shoot()}
   }
  }
  sim.hold(0,1);advance(120);sim.release();advance(180)
  assert.ok(sim.supported&&events===0,'stock contact before input, gravity '+y)
  sim.pressed=true;advance(14);sim.pressed=false;advance(480)
  assert.ok(sim.supported&&events===1,'stock contact after input, gravity '+y)
 }
}
