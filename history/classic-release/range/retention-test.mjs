import assert from 'node:assert/strict'
import {mount} from './motion.mjs'
import {properties} from './materials.mjs'
const z={x:0,y:0,z:0},down={...z,y:-28}
const defaults=()=>Array.from({length:7},()=>({pos:[0,0,0],size:1,depth:1}))
for(const id of [0,1]){
 const m=mount(id),a=defaults()
 const configure=()=>m.surfaces(a.map(properties),a.map(()=>0),a)
 const run=(t,g=z)=>{while(t-->0)m.advance(z,z,z,g);return m.sample()}
 configure()
 assert.ok(!m.separated)
 assert.ok(!('fit' in m.bounds))
 const idle=run(100)
 assert.equal(idle.padForce,0)
 assert.equal(idle.seat,0)
 m.releasePad=true
 const first=run(1)
 assert.ok(first.tab>0&&first.tab<1)
 assert.equal(run(100).tab,1)
 assert.equal(m.sample().seat,idle.seat)
 m.releasePad=false
 run(120)
 m.hold(1,1)
 const pulled=run(100)
 assert.ok(m.separated&&pulled.seat>m.socket.mouth)
 assert.equal(pulled.padForce,0)
 m.release()
 m.enter(m.socket.mouth,0)
 m.hold(1,0)
 const inserted=run(165)
 assert.equal(inserted.padForce,0)
 assert.ok(!m.separated&&Math.abs(inserted.seat)<.002)
 m.release()
 const moved=run(240,id?down:{...z,z:-28})
 assert.ok(moved.seat>m.socket.mouth&&m.separated)
 for(const [size,depth] of [[1.45,1],[1,.25]]){
  Object.assign(a[6],{size,depth})
  configure();m.enter(0,0);m.hold(1,1)
  const loose=run(165)
  assert.equal(loose.padForce,0)
  assert.ok(m.separated)
  m.release()
 }
 // Editing the starting pose must not move the fixed housing or attract
 // a magazine through empty space. A new insertion uses the same housing.
 for(const axis of [0,1,2])for(const delta of [-4,4]){
  const loose=mount(id),items=defaults()
  items[6].pos[axis]=delta
  loose.surfaces(items.map(properties),items.map(()=>0),items)
  assert.ok(loose.separated)
  loose.advance(z,z,z,z)
  const q=loose.sample()
  assert.ok(loose.separated,'disjoint bodies have no support')
  assert.equal(q.padForce,0)
  assert.equal([q.lateral,id?-q.seat:-q.cross,id?q.cross:-q.seat][axis],delta)
  loose.detach()
  loose.enter(loose.socket.mouth,0)
  loose.hold(1,-.12)
  for(let n=0;n<120;n++)loose.advance(z,z,z,z)
  assert.ok(!loose.separated,'inserting at the original housing still works')
 }
 console.log("pass",id,{inserted:inserted.seat,removed:pulled.seat})
}
