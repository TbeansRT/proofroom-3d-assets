import assert from 'node:assert/strict'
import {Vector3,Euler,Matrix4} from 'three'
import {trayModel} from './models.mjs'
import {faces} from './faces.mjs'
import {shapes,passesLip} from './contacts.mjs'
import {mount} from './motion.mjs'
import {properties} from './materials.mjs'
import {wallSection} from './tray-wall-check.mjs'

const z={x:0,y:0,z:0}
const make=(id,size=1,depth=1)=>{
 const m=mount(id)
 const a=Array.from({length:7},()=>({pos:[0,0,0],size:1,depth:1}))
 Object.assign(a[6],{size,depth})
 m.surfaces(a.map(properties),a.map(()=>0),a)
 return m
}
// Independent scene check. Clip the rendered triangular edges against
// the opening in housing coordinates, without the contact solver's wire cache.
function penetration(id,p,size,depth,section){
 const {socket}=shapes(id),{mag}=trayModel(id)
 const {positions:points,indices}=faces(mag)
 const m=new Matrix4().makeRotationFromEuler(new Euler(p.twist,0,p.sway,'XYZ'))
 m.scale(new Vector3(size,size,depth));m.setPosition(p.lateral,-p.seat,p.cross)
 let worst=-Infinity
 const check=a=>{worst=Math.max(worst,Math.abs(a.x)-socket.innerW/2,Math.abs(a.z)-socket.innerD/2)}
 const a=new Vector3(),b=new Vector3(),c=new Vector3()
 for(let k=0;k<indices.length;k+=3)for(let i=0;i<3;i++){
  a.fromArray(points,indices[k+i]*3).applyMatrix4(m)
  b.fromArray(points,indices[k+(i+1)%3]*3).applyMatrix4(m)
  if(a.y>=0&&a.y<=(section?section.height(a.z):socket.length))check(a)
  if(section)section.intersect(a,b,check)
  for(const plane of section?[0]:[0,socket.length]){
   if((a.y<plane)!==(b.y<plane))check(c.lerpVectors(a,b,(plane-a.y)/(b.y-a.y)))
  }
 }
 return worst
}
for(const id of [0,1]){
 const {box}=shapes(id)
 const slot=make(id).socket
 for(const side of [-1,1]){
  const x=side*(slot.space+slot.round/2)
  const m={x,d:slot.mouth-.001,vx:0,vd:-2}
  assert.ok(!passesLip(m,slot)&&!m.contact&&m.x===x,'no attraction across a gap')
  m.d=slot.mouth-slot.round/2
  assert.ok(!passesLip(m,slot)&&m.contact&&Math.abs(m.x)<Math.abs(x)&&side*m.vx<0)
  assert.ok(m.vd<0&&m.vd>-2)
  m.d=slot.mouth-slot.round-.001
  assert.ok(passesLip(m,slot)&&Math.abs(m.x)<=slot.space)
  const wide=side*(slot.space+slot.round*2)
  const flat={x:wide,d:slot.mouth-.02,vx:0,vd:-2}
  assert.ok(!passesLip(flat,slot)&&flat.d===slot.mouth&&flat.x===wide&&flat.vx===0&&flat.vd===0)
 }
 const g=id?{...z,z:28}:{...z,y:-28}
 const settle=(depth,gravity=g)=>{
  const m=make(id,1,depth)
  for(let n=0;n<960;n++)m.advance(z,z,z,gravity)
  const p=m.sample()
  assert.ok(!m.separated)
  return {angle:p.twist*180/Math.PI,offset:(p.cross-box.length*Math.sin(p.twist))/box.d}
 }
 const stock=settle(1),thin=settle(.95),opposite=settle(1,{x:0,y:-g.y,z:-g.z})
 console.log({id,stock,thin,opposite})
 assert.ok(stock.offset>0&&stock.offset<.1,'stock body must not sag by a large fraction of its thickness')
 assert.ok(Math.abs(stock.angle)>0&&Math.abs(thin.angle)>Math.abs(stock.angle)*2,'vary the actual section, keep the housing fixed')
 assert.ok(Math.abs(opposite.angle+stock.angle)<.01)
 assert.ok(make(id,1,1.1).separated)
 assert.deepEqual(settle(1,z),{angle:0,offset:0})
 const section=id===1?wallSection(trayModel(id).housing,shapes(id).socket):null
 let worst=-Infinity,diagonal=0,uncut=-Infinity
 for(const [size,depth] of [[1,1],[.975,.95],[1.005,1.01],[.9,.8]]){
  const m=make(id,size,depth)
  for(let n=0;n<1800;n++){
   const t=n*.053,load={x:19*Math.sin(t),y:-17*Math.cos(t*.6),z:15*Math.sin(t*.4)}
   const impulse=n%47?z:{x:9*Math.sin(t),y:7*Math.cos(t),z:-5*Math.sin(t*.3)}
   if(n%200===0)m.hold(1,-.1,Math.sin(t))
   if(n%200===80)m.hold(1,.1,0)
   m.advance(z,impulse,z,load)
   const p=m.sample()
   if(p.twist*p.sway!==0)diagonal++
   assert.ok(!m.separated,'a fitted body under load stays in the opening')
   if(n%23===0){
    worst=Math.max(worst,penetration(id,p,size,depth,section))
    if(section)uncut=Math.max(uncut,penetration(id,p,size,depth))
   }
  }
 }
 console.log({id,worst,diagonal,...section&&{uncut}})
 assert.ok(diagonal>1000&&worst<=1e-7)
}
