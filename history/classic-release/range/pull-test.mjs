import {mount} from './motion.mjs'
import assert from 'node:assert/strict'
const z={x:0,y:0,z:0},gravity={x:0,y:-28,z:0}
for(const id of [0,1])for(const dust of [false,true]){
 const m=mount(id);m.dust=dust
 const tick=(n=1)=>{while(n--)m.advance(z,z,z,gravity);return m.sample()}
 const drag=(dist)=>{m.hold(0,dist);return tick(120)}
 const free=()=>{m.release();return tick(300)}
 assert.ok(tick(60).stroke>.98,'must start at the front')
 assert.ok(drag(.34).stroke<.94)
 assert.ok(free().stroke>.97,'brief pull')
 const grip=drag(1)
 assert.ok(grip.stroke<.06,'full pull')
 const rest=free()
 console.log('pull',id,dust,grip.stroke.toFixed(3),rest.stroke.toFixed(3),rest.travel.toFixed(3),rest.contact)
 assert.ok(rest.stroke<.12,'released after full pull')
 assert.ok(rest.contact)
 assert.ok(Math.abs(rest.travel)<.12)
 assert.ok(drag(0).stroke<.12)
 assert.ok(free().stroke<.12)
 m.enter(.68,-1);m.hold(1,0);assert.ok(tick(200).stroke<.12&&!m.separated);m.release()
 m.pressed=true
 for(let round=0;round<5;round++){
  let t=0
  while(tick().stroke<1&&++t<150){}
  assert.ok(t<150,'physical forward motion')
  assert.ok(m.arrived,'only respond to an actual impact')
  assert.ok(id?Math.abs(m.sample().travel)<.11:m.sample().travel>1)
  m.shoot()
  m.pressed=round!==4
  let n=0
  while(tick().stroke>.05&&++n<120){}
  assert.ok(n<120,'physical return')
  if(round<2)console.log('elapsed',t,n)
 }
 const s=tick(200)
 assert.ok(s.stroke<.12&&s.contact,'last release')
}
console.log('PASS')
