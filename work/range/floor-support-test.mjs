import assert from 'node:assert/strict'
import * as T from 'three'
import R from '../physics/rapier.mjs'
import {makeKit,prepare} from './mesh-fixture.mjs'
import {KAR} from './catalog.mjs'
import {registerParts} from './bench-parts.mjs'
import {clipDisplay} from './classic-section.mjs'
import {def} from './sections.mjs'
import {looseFaces,meshDesc,faces} from './faces.mjs'
import {mount} from './motion.mjs'
import {weigh,sheetDensity} from './island.mjs'
import {passiveJoints} from './passive-joints.mjs'
import {scaleWorld,gravity,metre} from './connections.mjs'
import {looseShape} from './bench-shapes.mjs'
await R.init()
const v=(...p)=>new T.Vector3(...p)
// Isolated contact coupon: the frame is bolted to the test bench. Both
// movable parts keep their game bodies. No fixture touches the plate.
function fixture(absent=[],g=gravity){
 const k=makeKit(KAR,2),m=mount(KAR,null,k.code,k.jointSpace)
 prepare(k,def(2).items,m.sample())
 k.spare=clipDisplay(k)
 const reg=registerParts(k,KAR,k.code),list=[]
 const world=scaleWorld(new R.World(v(0,-g/metre,0))),queue=new R.EventQueue(true)
 world.numSolverIterations=8
 const body=world.createRigidBody(R.RigidBodyDesc.fixed())
 const include=new Set(['B4','A5','A6','B14','E10','B10'].filter(key=>!absent.includes(key)))
 let spring
 for(const {node,apply,stretch} of [{node:k.body},...k.inside.actors]){
  for(const key of reg.groups(node))if(include.has(key)){
   for(const data of looseFaces(node,node.scale,x=>reg.owners.get(x)===key)){
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.BufferAttribute(data.positions,3))
    geo.setIndex(new T.BufferAttribute(data.indices,1))
    const shapes=stretch?[meshDesc(R,data)]:looseShape(R,geo,v(1,1,1),key===reg.pack,false,reg.joints[key]?.kind==='R')
    for(const d of shapes){
     const c=world.createCollider(d.setTranslation(...node.position.toArray()).setRotation(node.quaternion),body)
     list.push({c,key,index:-1})
     if(key==='E10')spring=()=>{apply(m.sample());c.setShape(meshDesc(R,faces(node)).shape)}
    }
   }
  }
 }
 weigh(list,[],sheetDensity)
 const joint=passiveJoints({kit:k,reg,body,world,R})
 joint.mount(list)
 joint.remount(reg.assembly(k=>absent.includes(k)))
 const find=k=>list.find(p=>p.key===k)?.c.parent(),plate=find('A6'),pin=find('B14')
 const start=v().copy(plate.worldCom())
 const collect=b=>{
  let penetration=0,impulse=0
  const pairs={}
  if(b)for(let i=0;i<b.numColliders();i++){
   const c=b.collider(i)
   world.contactPairsWith(c,d=>world.contactPair(c,d,m=>{
    const key=list.find(p=>p.c===d)?.key
    for(let j=0;j<m.numContacts();j++){
     const load=m.contactImpulse(j)*metre
     impulse+=load
     penetration=Math.max(penetration,-m.contactDist(j)*metre)
     if(load)pairs[key]=(pairs[key]??0)+load
    }
   }))
  }
  return {penetration,impulse,pairs}
 }
 const dt=world.timestep
 function tick(ax=0,ay=0){
  if(ax)plate.applyImpulse(v(ax*plate.mass()*dt,0,0),true)
  if(ay&&pin)pin.applyImpulse(v(0,ay*pin.mass()*dt,0),true)
  joint.before();spring?.();world.step(queue);joint.after?.()
  if(pin)assert(Math.abs(k.plateCatch.lift-(pin.translation().y-k.plateCatch.anchor.y))<1e-7,'Spring must use the solved endpoint from this step')
  const speed=v().copy(plate.linvel()).length()*metre
  return {p:v().copy(plate.worldCom()).sub(start).multiplyScalar(metre).toArray(),speed,energy:.5*speed**2*plate.mass(),
   lift:pin?(pin.translation().y-k.plateCatch.anchor.y)*metre:null,plate:collect(plate),pin:collect(pin),off:joint.unseated().includes('A6')}
 }
 return {tick,pin,plate,dt,k,free(){joint.dispose();queue.free();world.free()}}
}
// Identical impulses on the plate. Test the two load paths separately.
for(const [absent,press,falls] of [[[],0,false],[[],130,true],[['B14'],0,true],[['E10'],0,false],[['B4','B14','E10'],0,true]]){
 const t=fixture(absent)
 const data=Array.from({length:180},(_,i)=>t.tick(i>=55&&i<90?-30:0,i>=27&&i<92?press:0))
 const end=data.at(-1),gap=t.k.plateCatch.gap*metre
 assert(t.plate.isDynamic()&&t.plate.mass()>0)
 assert.equal(end.off,falls)
 assert(data.every(d=>[...d.p,d.speed,d.energy,d.plate.penetration,d.plate.impulse].every(Number.isFinite)))
 assert.equal(data.some(d=>d.plate.pairs.B4>0),!absent.includes('B4'))
 if(falls)assert(end.p[1]<-.05)
 else{
  assert(data.some(d=>d.plate.pairs.B14>0))
  assert(Math.abs(end.p[0])<2*gap&&Math.abs(end.p[1])<gap)
 }
 const depth=Math.max(...data.map(d=>d.plate.penetration))
 assert(depth<gap,'overlap exceeded the available gap')
 console.log(absent.join('/')||'full',press?'loaded':'resting',end.off,depth,end.p,end.speed,end.energy)
 t.free()
}
// Remove gravity in this comparison so only E10 can produce return work.
for(const absent of [[],['E10']]){
 const t=fixture(absent,0)
 const trace=Array.from({length:90},(_,i)=>t.tick(0,i<14?28:0))
 assert(trace[13].lift>0)
 const ratio=trace.at(-1).lift/trace[13].lift
 assert(absent.length?ratio>.95:Math.abs(ratio)<.01)
 t.free()
}
console.log('PASS separate plate, shoulder, moving slider and return load')
