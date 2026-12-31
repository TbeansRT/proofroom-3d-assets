import assert from 'node:assert/strict'
import {mount} from './motion.mjs'
import {tickets} from './tickets.mjs'

const z={x:0,y:0,z:0},gravity={x:0,y:-28,z:0}
const failures=[]
for(const id of [0,1])for(const dust of [false,true]){
 const g={reach:id?1.03:1.2,span:id?.221:.368,port:id?-1.31:-.032,lip:.96,goal:1,open:true,access:true,escape:true}
 let failed=0,coasting=0
 for(const pull of [40,85,120])for(const rest of [36,90,180])for(let duration=0;duration<144;duration++){
  const m=mount(id),b=tickets(g,id?30:32)
  m.dust=dust
  let shots=0,afterRelease=0
  function step(n){
   for(let j=0;j<n;j++){
    m.advance(z,z,z,gravity)
    b.tick(m.sample(),true)
    if(b.hitNow&&b.score()){
     if(!m.pressed)afterRelease++
     shots++;m.shoot()
    }
   }
  }
  m.hold(0,1);step(pull);m.release()
  // Supply the freely sliding tray by hand for this input test.
  if(id){m.enter(0,0);m.hold(1,0)}
  step(rest)
  assert.ok(m.supported)
  m.pressed=true;step(duration)
  const before=m.sample()
  m.pressed=false
  assert.deepEqual(m.sample(),before,'Releasing input cannot teleport or stop the moving parts')
  step(300)
  const settled=m.sample()
  const stuck=!m.supported||settled.contact<=0||Math.abs(settled.speed)>.001||b.missed
  if(stuck||afterRelease>1||duration===0&&shots||duration>=14&&!shots||duration===14&&(shots!==1||afterRelease!==1)){
   failed++
   failures.push({id,dust,pull,rest,duration,stuck,shots,afterRelease,stroke:settled.stroke})
  }
  if(duration===14&&afterRelease===1)coasting++
  if(duration===143)assert.ok(shots>=3,'A held trigger should sustain motion')
 }
 console.log({id,dust,checked:9*144,failed,coasting})
}
if(failures.length)console.log('First failures',failures.slice(0,3))
assert.equal(failures.length,0,'Every stock release must settle through contact')
