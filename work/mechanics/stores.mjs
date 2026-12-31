import R from './native/solver.mjs'
import {check,xyz,inv,rotate,norm,com,vec,sub,add,mul,dot,cross,angularMobility,localToWorld} from './math.mjs'

// Finite, single-use game energy. A port has two actual load points. Neither
// endpoint receives a target velocity, a transform, or an extra recoil force.
export function makeStores(lab){
  lab.serial=0
  lab.zones=new Set()
  lab.pulses=new Map()
  lab.sensors=new Set(lab.design.stores.filter(s=>s.sensor?.axis).map(s=>s.sensor.on))
  lab.loss.absorbed=0
  for(const spec of lab.design.stores)lab.stores.set(spec.id,{spec,state:{
    id:spec.id,energy:spec.energy,remaining:spec.energy,spent:0,measured:0,
    status:'ready',releases:0,event:null,elapsed:0,impulse:0,scheduled:0,unused:0
  }})
}
export function activate(lab,id,hit){
  const cell=lab.stores.get(id)
  check(cell,'没有此储能单元 '+id)
  const s=cell.state
  if(s.releases||!s.energy){
    if(!hit)lab.changes.push({type:'unused',id})
    return
  }
  // A surface detector is a read-only input. It cannot be clicked to create
  // a contact. Manual activation is a separate connector in a test blueprint.
  check(!cell.spec.sensor||hit,'该储能单元由局部接触激活')
  s.releases++
  s.event=++lab.serial
  s.status='active'
  lab.changes.push({type:'activate',id,event:s.event,hit})
}
// Project only the solved load inside the local sensing surface. An unrelated
// point of the same collider pair cannot contribute its speed or impulse.
function faceLoads(lab,e,z){
  const output=new Map(),axis=rotate(e.rotation,z.axis)
  for(const {other,sign,points:t} of lab.sensorPoints.get(z.on)??[]){
    for(let i=0;i<t.length;i+=15){
      const normal=[sign*t[i+3],sign*t[i+4],sign*t[i+5]]
      const impulse=t[i+7]*dot(axis,normal)
      if(impulse<=0)continue
      const j=i+(sign===1?8:11)
      const local=[t[j],t[j+1],t[j+2]]
      // A disk senses only the authored face. Use the world's existing
      // contact tolerance for surface witnesses, never the rim or sidewall.
      const offset=sub(local,z.center)
      if(Math.abs(dot(offset,z.axis))>lab.world.integrationParameters.normalizedAllowedLinearError||
          norm(offset)>z.radius)continue
      const hit=output.get(other)??{on:z.on,other,local:[0,0,0],impulse:0,speed:0,points:0}
      hit.impulse+=impulse
      hit.speed+=t[i+14]*impulse
      hit.local=add(hit.local,mul(local,impulse))
      hit.points++
      output.set(other,hit)
    }
  }
  for(const hit of output.values()){
    hit.speed/=hit.impulse
    hit.local=mul(hit.local,1/hit.impulse)
  }
  return output.values()
}
// Impulse belongs to one continuous initial approach. Close the window on
// unloading, loss of contact, or expiry. Never turn resting pressure into a
// later impact by summing over the full time the bodies touch.
function pulse(lab,key,hit,z,h){
  const old=lab.pulses.get(key)
  if(hit.speed<z.speed||lab.zones.has(key)&&!old)return null
  if(!old)return {...hit,elapsed:h}
  if(old.elapsed+h>z.window*(1+16*Number.EPSILON))return null
  const sum=old.impulse+hit.impulse
  const local=add(mul(old.local,old.impulse/sum),mul(hit.local,hit.impulse/sum))
  return {...hit,elapsed:old.elapsed+h,local,points:old.points+hit.points,impulse:sum,
    speed:(old.speed*old.impulse+hit.speed*hit.impulse)/sum}
}
export function detect(lab,contacts,h){
  if(!lab.stores.size)return
  const current=new Set(),pending=new Map()
  for(const [id,{spec,state}] of lab.stores){
    const z=spec.sensor
    if(!z||state.releases||!state.energy)continue
    const e=lab.part(z.on)
    if(z.axis){
      for(const hit of faceLoads(lab,e,z)){
        const key=JSON.stringify([id,hit.other])
        current.add(key)
        const event=pulse(lab,key,hit,z,h)
        if(!event)continue
        // The normal impulse's first moment gives the line of action on
        // the plate. A centred flat load can have witnesses only on the rim.
        // This is a readout. All actual point impulses stay in the solve.
        const supported=z.supportRadius===undefined||
          norm(cross(sub(event.local,z.center),z.axis))<=z.supportRadius
        if(supported&&event.impulse>=(z.minImpulse??0)){
          activate(lab,id,event)
          break
        }
        if(z.window&&event.elapsed<z.window)pending.set(key,event)
      }
      continue
    }
    for(const c of contacts){
      if(c.a!==z.on&&c.b!==z.on)continue
      if(!c.normalImpulse)continue
      const point=c.a===z.on?c.point:c.pointB
      const local=add(xyz(e.body.localCom()),rotate(inv(e.rotation),sub(point,e.origin)))
      if(norm(sub(local,z.center))>z.radius)continue
      const other=c.a===z.on?c.b:c.a
      const k=JSON.stringify([id,other])
      current.add(k)
      if(lab.zones.has(k))continue
      // A game impact detector may also carry a momentum rating. A new
      // touch must transfer its own impulse, never accumulate a static load.
      if(c.closingSpeed>=z.speed&&c.normalImpulse>=(z.minImpulse??0)){
        activate(lab,id,{on:z.on,other,local,speed:c.closingSpeed,impulse:c.normalImpulse})
        break
      }
    }
  }
  lab.zones=current
  lab.pulses=pending
}
function tip(body,point,direction){
  const p=localToWorld(body,point)
  const arm=sub(p,com(body)),spin=cross(arm,direction)
  return {body,p,direction,spin,mobility:body.isFixed()?0:body.invMass()+angularMobility(body,spin)}
}
function rate(r,b){
  return dot(r.direction,xyz(b.linvel()))+dot(r.spin,xyz(b.angvel()))
}
function speed(p,world){
  let v=0
  for(const r of p.ends)v+=rate(r,world?world.getRigidBody(r.body.handle):r.body)
  return v
}
function apply(ports,h,world){
  for(const p of ports)for(const r of p.ends){
    const b=world?world.getRigidBody(r.body.handle):r.body
    if(!b.isFixed())b.addForceAtPoint(vec(mul(r.direction,p.j/h)),vec(r.p),true)
  }
}
function portWork(p,world){
  return .5*p.j*(p.start+speed(p,world))
}
// A trial solve includes the same loads, bearings and contacts as the live
// interval. It only chooses the magnitude of the paired force before it is
// submitted. The discarded world cannot advance or reposition the live one.
function budget(lab,ports,h){
  const bytes=lab.world.takeSnapshot()
  for(let i=0;i<12;i++){
    const trial=R.World.restoreSnapshot(bytes)
    let reduced=false
    try{
      apply(ports,h,trial)
      trial.step()
      for(const p of ports){
        const w=portWork(p,trial)
        if(w>p.quota*(1+2e-5)){
          p.j*=p.quota/w
          reduced=true
        }
      }
    }finally{trial.free()}
    if(!reduced)return
  }
  throw Error('有限储能的耦合载荷未收敛，请检查试验记录')
}
export function startPorts(lab,h){
  const ports=[]
  for(const {state:s,spec:d} of lab.stores.values()){
    if(s.status!=='active')continue
    if(d.link&&!lab.linked(d.link)){
      s.status='interrupted'
      lab.changes.push({type:s.status,id:s.id,event:s.event})
      continue
    }
    const duration=d.duration??lab.dt
    const elapsed=s.elapsed+h
    const complete=elapsed>=duration-Number.EPSILON*32*Math.max(1,duration)
    const scheduled=complete?s.energy:s.energy*elapsed/duration
    const quota=scheduled-s.scheduled
    const a=lab.part(d.a),b=lab.part(d.b)
    const line=sub(localToWorld(b.body,d.pb),localToWorld(a.body,d.pa))
    const length=norm(line)
    const n=length?mul(line,1/length):[0,0,0]
    const ends=[tip(a.body,d.pa,mul(n,-1)),tip(b.body,d.pb,n)]
    const k=ends[0].mobility+ends[1].mobility
    const p={s,ends,quota,scheduled,complete,elapsed:complete?duration:elapsed}
    const v=p.start=speed(p)
    // Free response: dW = v J + k J^2 / 2. This is finite from rest.
    // For approaching endpoints use the other algebraic form to avoid cancellation.
    const root=Math.sqrt(v*v+2*k*quota)
    p.j=k&&length&&quota?(v<0?(root-v)/k:2*quota/(v+root)):0
    // A rated actuator can only supply F dt in its declared active window.
    // This limits the external effort at a stalled port, never the bodies.
    if(d.ratedForce!==undefined)p.j=Math.min(p.j,d.ratedForce*(p.elapsed-s.elapsed))
    ports.push(p)
    a.loaded=b.loaded=true
  }
  if(ports.length){
    budget(lab,ports,h)
    apply(ports,h)
  }
  return ports
}
export function endPorts(lab,ports){
  for(const p of ports){
    const {s}=p,observed=portWork(p)
    s.impulse+=p.j
    s.measured+=observed
    // The unit reserves only this interval's tranche. Unused work remains
    // in the cell. Negative work is absorbed, never automatically recharged.
    // Leave small float errors visible in measured and in the global balance.
    if(observed<0)lab.loss.absorbed-=observed
    const supplied=observed>=p.quota*(1-2e-5)?p.quota:Math.max(observed,0)
    s.unused+=p.quota-supplied
    s.spent=p.scheduled-s.unused
    s.remaining=s.energy-p.scheduled+s.unused
    s.elapsed=p.elapsed
    s.scheduled=p.scheduled
    if(p.complete){
      s.status='spent'
      lab.changes.push({type:'spent',id:s.id,event:s.event,spent:s.spent,remaining:s.remaining})
    }
  }
}
