import assert from 'node:assert/strict'
import {mount,SLIDE} from './motion.mjs'
const zero={x:0,y:0,z:0},down={x:0,y:-28,z:0}
for(const id of [0,1])for(const direction of [1,-1]){
 const m=mount(id)
 function step(n=1){
  for(let j=0;j<n;j++)m.advance(zero,zero,zero,down)
  return m.sample()
 }
 m.hold(0,1);step(120);m.release();step(160)
 assert.ok(m.supported)
 m.pressed=true
 if(direction<0){step(160);m.shoot()}
 let first
 for(let k=0;k<120;k++){
  const v=step()
  if(v.stroke>.28&&v.stroke<.7&&Math.sign(v.speed)===direction){first=v;break}
 }
 assert.ok(first)
 const part=id?SLIDE:0
 m.hold(part,0)
 assert.deepEqual(m.sample(),first)
 const held=step(110)
 assert.ok(Math.abs(held.stroke-first.stroke)<.12,'capture moving part from current location')
 assert.ok(held.finger<-.07)
 m.hold(part,.16)
 const left=step(96)
 assert.ok(left.stroke<held.stroke-.09)
 m.hold(part,-.12)
 const right=step(96)
 assert.ok(right.stroke>first.stroke+.1)
 m.pressed=false
 assert.ok(step(72).finger>-.02)
 m.pressed=true;step(48)
 const before=m.sample()
 m.release()
 assert.deepEqual(m.sample(),before)
 assert.ok(step(90).stroke>.98)
 console.log('PASS capture, bidirectional, independent release',id,direction,first.stroke.toFixed(2),held.stroke.toFixed(2))
}
const crank=mount(1)
crank.hold(0,.7)
for(let i=0;i<16;i++)crank.advance(zero,zero,zero,down)
crank.release()
for(let i=0;i<5;i++)crank.advance(zero,zero,zero,down)
const offset=crank.sample().travel
crank.hold(0,0)
for(let i=0;i<70;i++)crank.advance(zero,zero,zero,down)
assert.ok(Math.abs(offset-crank.sample().travel)<.02)
console.log('PASS independent crank follows its own cursor origin')
