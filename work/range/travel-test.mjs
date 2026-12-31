import assert from "node:assert/strict"
import {mount} from './motion.mjs'
const z={x:0,y:0,z:0},gravity={x:0,y:-28,z:0}
for(const id of [0,1])for(const dust of [false,true]){
 const m=mount(id);m.dust=dust
 const tick=()=>{m.advance(z,z,z,gravity);return m.sample()}
 const pull=()=>{m.hold(0,1);for(let i=0;i<99;i++)tick();m.release();for(let i=0;i<120;i++)tick()}
 assert.ok(m.sample().stroke===1)
 m.enter(.68,-1);m.hold(1,0)
 for(let i=0;i<270;i++)assert.ok(tick().stroke>.95)
 pull()
 assert.ok(m.supported)
 const before=tick().stroke
 m.enter(.68,-1);m.hold(1,0)
 for(let i=0;i<260;i++)assert.ok(Math.abs(tick().stroke-before)<.025)
 m.hold(0,0)
 for(let i=0;i<70;i++)assert.ok(tick().stroke<.12)
 m.release()
}
console.log('Reload and drag tested on both models')
