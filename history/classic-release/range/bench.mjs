import {mount} from './motion.mjs'
import {tickets} from './tickets.mjs'
const z={x:0,y:0,z:0},gravity={x:0,y:-28,z:0}
for(const id of [0,1])for(const level of [0,1,2]){
 const g={reach:id?1.03:1.2,span:id?.221:.368,port:id?-1.31:-.032,lip:.96,goal:1,open:true,access:true,escape:true}
 const m=mount(id);m.dust=level===1;m.resistance=level===2
 const b=tickets(g,32),phases=[],score=[],exits=[]
 function step(n=1){
  while(n--){
   m.advance(z,z,z,gravity)
   const exit=b.tick(m.sample(),true)
   if(exit)exits.push(exit.key)
   const a=b.view()
   if(a.phase!==phases.at(-1))phases.push(a.phase)
   if(b.inGoal&&!b.failed){
    score.push(a.momentum);b.score();m.shoot()
    if(score.length===8)m.pressed=false
   }
  }
 }
 step(30);m.hold(0,1);step(130);m.release();step(200);m.pressed=true;step(800)
 console.log({id,level,score,exits,phases:phases.join(''),momentum:b.view().momentum,end:m.sample().stroke})
}
