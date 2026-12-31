import {mount} from './motion.mjs'
import {tickets} from './tickets.mjs'
const z={x:0,y:0,z:0}
const board={reach:3,span:1,port:0,lip:1,goal:1,open:true,access:true,escape:true}
for(const id of [0,1])for(const duration of [14,id?38:26]){
 const m=mount(id)
 const b=tickets(board,id?30:32)
 const log=[]
 const tick=()=>{m.advance(z,z,z,z);let p=m.sample();b.tick(p,true);if(b.hitNow&&b.score())m.shoot();return p}
 m.hold(0,1);for(let i=0;i<120;i++)tick()
 m.release();for(let i=0;i<180;i++)tick()
 const supported=m.supported
 const trajectory=[]
 for(let i=0;i<1600;i++){
  m.pressed=i<duration
  const p=tick()
  if(i<100)trajectory.push({...p,pressed:m.pressed,i})
  if(b.view().contact===2)log.push([i,b.view().momentum,m.pressed])
 }
 const after=trajectory.slice(log[0][0]+1)
 const prior=after.findIndex(p=>p.speed>0)
 const rev=after.slice(0,prior+1)
 const rightContact=after.findIndex(p=>p.pad>0&&p.stroke<.30)
 const mid=rev.length?rev.reduce((a,b)=>b.stroke<a.stroke?b:a):null
 console.log({id,duration,supported,count:log.length,hits:log.slice(0,3),minStroke:mid?.stroke,at:mid?.i,settled:m.supported,end:m.sample().stroke})
 if(duration===14)console.table(after.slice(rightContact-1,rightContact+6).map(({i,stroke,speed,pad,contact,finger,pressed})=>({i,stroke:stroke.toFixed(4),speed:speed.toFixed(4),pad:pad.toFixed(4),contact:contact.toFixed(4),finger:finger.toFixed(4),pressed})))
}
