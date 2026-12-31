import assert from 'node:assert/strict'
import {tickets,minMomentum} from './tickets.mjs'
const g={reach:3,span:1,lip:1,goal:1,port:0,open:true,access:true,escape:true}
const pose=(stroke,impact=0)=>({stroke,speed:0,impact,weight:1})
const round=(speed,change={},connected=true,weight=1)=>{
 const b=tickets({...g,...change},4)
 for(let j=0;j<36;j++)b.tick(pose(0),connected)
 b.tick(pose(.75),connected)
 b.tick({...pose(1,speed),weight},connected)
 return b
}
for(const weight of [.54,1,1.35]){
 const b=round(30,{},true,weight)
 assert.equal(b.view().momentum,Math.floor(90*weight))
 assert.equal(b.hitNow,true)
 assert.equal(b.score(),weight>=1)
 assert.equal(b.score(),false)
 b.tick({...pose(1,260),weight:2},true)
 assert.equal(b.hitNow,false)
 assert.equal(b.view().momentum,Math.floor(90*weight))
}
for(const speed of [0,10,24.999,25,25.1,42]){
 const b=round(speed)
 const pass=speed>=25
 assert.equal(b.view().momentum,Math.floor(speed*3))
 assert.equal(b.inGoal,true)
 assert.equal(b.failed,!pass)
 for(let j=0;j<1000;j++)b.tick(pose(1,999),true)
 assert.equal(b.score(),pass)
 assert.equal(b.score(),false)
 assert.equal(b.ammo,pass?3:4)
 if(pass)continue
 assert.equal(b.view().counter.key,1)
 let full
 for(let j=0;j<120;j++)full??=b.tick(pose(Math.max(0,1-.08*j)),true)
 assert.equal(full.key,1);assert.equal(full.used,false);assert.equal(b.ammo,3)
}
for(const b of [round(42,{open:false}),round(42,{access:false}),round(42,{},false)]){
 assert.equal(b.score(),false);assert.equal(b.ammo,4);assert.equal(b.view().momentum,null)
}
for(const escape of [false,true]){
 const b=round(32,{escape})
 assert.equal(b.score(),true)
 let item
 for(let j=0;j<120;j++)item??=b.tick(pose(Math.max(0,1-.08*j)),true)
 assert.equal(b.obstructed,!escape)
 if(!escape){
  assert.equal(b.view().counter.key,1)
  assert.equal(b.ammo,3)
 }else assert.ok(item?.used&&item.key===1)
}
for(const next of [0,4]){
 const b=tickets({...g,spacing:1},4)
 for(let j=0;j<36;j++)b.tick(pose(0),true)
 b.tick(pose(.75),true)
 assert.equal(b.stock,3)
 b.replace(next)
 b.tick(pose(1,32),!!next)
 assert.ok(b.score())
 assert.equal(b.stock,next)
 assert.equal(b.ammo,next)
}
console.log('PASS. Independent counter after detaching, momentum threshold',minMomentum,'exact, lower, higher, first sample, no retries, blocked, released, manually withdrawn.')
