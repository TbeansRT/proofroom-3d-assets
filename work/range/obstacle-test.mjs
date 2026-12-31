import assert from 'node:assert/strict'
import R from '../physics/rapier.mjs'
import * as T from 'three'
import {plateContacts} from './plates.mjs'
import {makeKit,prepare} from './mesh-fixture.mjs'
import {faces} from './faces.mjs'
const rigs=[makeKit(0),makeKit(1)]
import {shapes} from './contacts.mjs'
import {mount} from './motion.mjs'
import {wearCost,properties} from './materials.mjs'
await R.init()
const v=(...p)=>new T.Vector3(...p),z=v(),gravity=v(0,-28)
const rectangle=(x,y,w,h)=>[[x-w,y-h],[x+w,y-h],[x+w,y+h],[x-w,y+h]]
function trial(id,part,fn){
 const {box,reach,half}=shapes(id)
 const center=rigs[id].inside.position(0).x+reach,base=v(center-reach)
 const feed=id?v(1.62,-.972):v(2.208,-.009,-.726)
 const pivot=id?v(-.585,-.6):v(-.84,-.817)
 const items=Array.from({length:7},()=>({size:1,depth:1,pos:[0,0,0]}))
 const board={size:1,depth:1,pos:[center-half-.59,0,0],holes:[],points:rectangle(0,0,.05,.32),...part}
 items.push(board)
 const materials=items.map(properties),damage=items.map(()=>0)
 let walls
 try{
  const kit=rigs[id],m=mount(id)
  prepare(kit,items,m.sample())
  const panel=kit.inside.modules[7]
  panel.updateMatrix()
  const data=faces(panel,panel.matrix)
  kit.inside.counterPoint=c=>v(c.x,0,c.z)
  const strike=(i,load)=>{if(!part.off)damage[i]=Math.min(1,damage[i]+wearCost(load,materials[i]))}
  walls=plateContacts(R,kit,id,[{index:7,data}],materials,damage,strike)
  m.surfaces(materials,damage,items);m.plates=walls
  const hits=[]
  function tick(n){
   while(n--){
    walls.metrics.hit=null;m.advance(z,z,z,gravity)
    if(walls.metrics.hit)hits.push(walls.metrics.hit)
   }
   return m.sample()
  }
  return fn({m,tick,damage,hits,walls,feed,box,kit})
 }finally{walls?.dispose()}
}
for(const id of [0,1]){
 for(const steps of [5,180])trial(id,{material:'wood'},({m,tick,hits,damage})=>{
  for(let i=0;i<=steps;i++){m.hold(0,i/steps);tick(1)}
  const end=tick(80)
  assert.ok(hits.length)
  if(steps===5)assert.ok(damage[7]===1&&end.stroke<.1)
  else assert.ok(damage[7]<.01&&end.stroke>.4)
  console.log('same panel, motion duration',id,steps,'wear',damage[7],'peak',Math.max(...hits.map(a=>a.speed)))
 })
 for(const top of [false,true])for(const mat of ['wood','steel'])for(const off of [false,true]){
  trial(id,{top,material:mat,off},({m,tick,damage,hits})=>{
   m.hold(0,1)
   const first=tick(90),wear=damage[7]
   const end=tick(160)
   console.log(id,mat,top,off,first.stroke.toFixed(4),wear.toFixed(4),damage[7].toFixed(4),hits.length,hits[0]?.speed.toFixed(2))
   assert.ok(hits.length)
   if(mat==='wood'&&!off){assert.equal(wear,1);assert.ok(end.stroke<.15);return}
   assert.ok(end.stroke>.34&&end.stroke<.78)
   assert.ok(Math.abs(first.stroke-end.stroke)<.00015)
   if(off)assert.equal(wear,0)
   assert.ok(Math.abs(wear-damage[7])<.00001,'resting contact must not eat the plate')
   m.release()
   assert.ok(tick(220).stroke>.98)
  })
 }
 const {box}=shapes(id)
 const x=id?1.62:2.208,axial=(id?-.972:-.726)-box.length-.27
 const place=id?[x,axial,0]:[x,-.009,axial]
 for(const hole of [0,.14,.43]){
  trial(id,{top:!!id,pos:place,depth:.25,points:rectangle(0,0,.54,.55),holes:hole?[[0,0,hole]]:[],off:true},({m,tick,hits,kit,walls})=>{
   const probe=new R.World(z),panel=kit.inside.modules[7]
   const obstacle=faces(panel,panel.matrix),moving=faces(kit.mag)
   const rigid=data=>probe.createCollider(R.ColliderDesc.trimesh(data.positions,data.indices))
   const a=rigid(moving),b=rigid(obstacle)
   m.releasePad=true;m.hold(1,2)
   let p,worst=Infinity
   try{
    for(let j=0;j<95;j++){
     p=tick(1)
     kit.inside.placeTray(p)
     a.setTranslation(kit.mag.position);a.setRotation(kit.mag.quaternion)
     worst=Math.min(worst,a.contactCollider(b,.03)?.distance??Infinity)
    }
   }finally{probe.free()}
   assert.ok(worst>=-1e-6,'no penetration in any frame during sustained drag, min '+worst)
   console.log(id,'hole',hole,p.seat,hits[0]?.key)
   if(hole>.4)assert.ok(p.seat>m.socket.mouth)
   else assert.ok(p.seat>.2&&p.seat<.29)
  })
 }
 // Air beside the magazine used to block a second, invisible release.
 for(const pos of (id?[[1.197,-1.06,.181],[1.616,-.444,.204]]:[[1.785,.165,-.82]])){
  trial(id,{top:!id,depth:pos[1]===-.444?.25:.45,pos,points:rectangle(0,0,.02,.11),off:true},({m,tick,hits})=>{
   m.releasePad=true;m.hold(1,1)
   const p=tick(160)
   assert.ok(!hits.some(h=>h.key==='tab'),'empty space must not block the release')
   assert.ok(m.separated&&p.tab>.9&&p.seat>m.socket.mouth)
  })
 }
 // Block only the back of the moving link with a drawn surface.
 trial(id,{top:!id,depth:.25,pos:id?[1.798,-.865,.199]:[2.014,-.201,-.62],points:rectangle(0,0,.012,.035),off:true},({m,tick,hits})=>{
  m.releasePad=true
  const contact=tick(40).tab
  m.hold(1,1)
  const p=tick(160)
  console.log('blocked link',id,p.tab,p.seat,p.padForce,hits[0])
  assert.ok(hits.some(h=>h.key==='tab'))
  assert.ok(!m.separated&&p.tab<=contact+.001&&p.padForce>0,'a drawn surface must also resist pressure from the tray')
 })
}
trial(0,{off:true,pos:[.5,0,0]},({walls})=>{
 const c={x:.95,v:22,z:0,w:0,turn:0}
 assert.ok(walls.counter(c,'x',0,22))
 assert.ok(c.x>0&&c.x<.5&&c.v<=0)
 assert.equal(walls.metrics.hit.key,'token')
})
trial(1,{off:true,pos:[0,0,.4],depth:.25},({walls})=>{
 const c={x:0,v:0,z:.85,w:32,turn:0}
 assert.ok(walls.counter(c,'z',0,32))
 assert.ok(c.z>0&&c.z<.4&&c.w<=0)
})
for(const id of [0,1]){
 const {half,reach}=shapes(id)
 const fixed=id?-1.47:-.99,front=rigs[id].inside.position(0).x+reach-half
 const x=fixed+(front-fixed)*7.5/13
 // On the twin winding, the axis passes through an actual guide opening.
 // Check it and the neighbouring solid web with the same drawn profile.
 const samples=id?[[.055,.133,'spring'],[0,.133,null],[0,0,'stroke']]:[[.12,0,'spring'],[0,0,'stroke']]
 for(const [y,z,key] of samples){
  trial(id,{off:true,pos:[x,y,z],points:rectangle(0,0,.009,.009),depth:.25},({m,tick,hits})=>{
   m.hold(0,1)
   const end=tick(75)
   if(!key){
    assert.equal(hits.length,0,'the moving solid cannot cover its own opening')
    assert.ok(end.stroke<.01)
   }else{
    assert.equal(hits[0]?.key,key)
    assert.ok(key==='spring'?end.stroke>.94:end.stroke<.4)
   }
   m.release()
   const rest=tick(220)
   if(key)assert.ok(rest.stroke>.98)
   else assert.ok(m.supported&&rest.stroke<.05)
  })
 }
}
for(const id of [0,1])trial(id,{off:true,pos:id?[1.62,0,0]:[2.208,-.009,0],top:!!id,depth:.25,points:rectangle(0,0,.09,.09)},({m,tick,hits,walls,kit})=>{
 const p=m.sample()
 const hit=walls.lift(p,32,-1,0,1.1,2.0)

 assert.ok(hit.x>-1&&hit.x<0)
 assert.equal(walls.metrics.hit.key,'stack')
 // Test where the enlarged mesh actually touches the drawn surface.
 const at=kit.inside.stockPose(0,hit.x).p,axis=id?'y':'z'
 const point=v(...walls.metrics.hit.point)
 assert.ok(Math.abs(point[axis]-at[axis]-kit.inside.diameter/2)<.0015)
 assert.ok(Math.abs(point[axis]+.085*.25/2)<.00001)
 assert.ok(Math.abs(walls.metrics.hit.point[0]-kit.magHome.x)<.091)
})
console.log('PASS plate contacts including stack and deforming springs')
