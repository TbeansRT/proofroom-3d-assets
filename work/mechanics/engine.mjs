import R from './native/solver.mjs'
import {readDesign} from './blueprint.mjs'
import {drive,inputDevice,finishForces} from './inputs.mjs'
import {inputTool,finishTool,toolState} from './handling.mjs'
import {rigidBody} from './islands.mjs'
import {initGroups,alterLink,linkInfo} from './links.mjs'
import {shapeOf} from './surface.mjs'
import {xyz,xyzw,vec,quat,zero,v3,check,sub,mul,add,norm,com,kinetic,localToWorld} from './math.mjs'

import {loadMaterials,prepareMaterials,finishMaterials,strainEnergy,flexIntervals} from './materials.mjs'
import {nextImpact,sweepMode} from './timing.mjs'
import {measureJoints,jointReadings,ledger} from './energy.mjs'
import {mismatch} from './record.mjs'
import {makeStores,activate,startPorts,endPorts,detect} from './stores.mjs'
let ready
export async function createLab(blueprint,{dt=1/240}={}){
  await (ready??=R.init())
  check(Number.isFinite(Math.fround(dt))&&Math.fround(dt)>0,'物理步长必须为求解器可表示的正数')
  const lab=new Lab(readDesign(blueprint),dt)
  try{lab.build();return lab}catch(e){lab.dispose();throw e}
}

export class Lab{
  constructor(design,dt){
    this.design=design
    this.dt=dt
    this.tick=0
    this.world=new R.World(vec(design.gravity))
    this.world.timestep=dt
    // Fixed time, small-step contact iterations. CCD acts only at a swept contact.
    this.world.numSolverIterations=8
    // Numerical contact compliance only. At 30 Hz, even after TOI splitting,
    // a ball under a second moving body settled millimetres into a rigid wall.
    // 240 Hz is an SI contact calibration, independent of the render rate.
    this.world.integrationParameters.contact_natural_frequency=240
    // Solver regularization only. Retain the default stiffness of the rigid
    // rows. Damping slows error correction at short time steps without
    // adding physical damping along a hinge or a slider's free axis.
    this.world.integrationParameters.raw.joint_damping_ratio=128
    // Native default 1 mm contact tolerance caused measurable drift on the
    // plane. This is the solver error allowance in m, not geometry padding.
    this.world.integrationParameters.normalizedAllowedLinearError=.000025
    // An overly long speculative contact on approaching elastic bodies spends
    // kinetic energy before impact. Keep prediction at the same spatial resolution.
    this.world.integrationParameters.normalizedPredictionDistance=.000025
    this.world.integrationParameters.maxCcdSubsteps=4
    this.events=new R.EventQueue(true)
    this.bodies=new Map()
    this.sheets=[]
    this.owner=new Map()
    this.joints=new Map()
    this.linkById=new Map(design.links.map(l=>[l.id,l]))
    this.controls=new Map(design.controls.map(c=>[c.id,c]))
    this.pressing=new Map()
    this.hands=new Map()
    this.held=!!design.fixture
    this.tool=null
    this.pending=[]
    this.log=[]
    this.contacts=[]
    this.changes=[]
    this.wear=true
    this.springs=new Map()
    this.work=0
    this.numerical={joints:0,contact:0}
    this.stores=new Map()
    this.jointMeter=new Map()
  }
  get time(){return this.tick*this.dt}
  build(){
    const cache=new Map()
    for(const spec of this.design.parts){
      const {geometry,colliders,volume,area}=shapeOf(spec,cache)
      const material=this.design.materials[spec.material]
      const density=volume?(spec.mass===undefined?material.density:spec.mass/volume):undefined
      const expectedMass=spec.mass??density*volume
      // The only fixed bodies are explicitly identified environment supports.
      // All pose/velocity initializers below belong to blueprint import, never stepping.
      const desc=spec.fixed?R.RigidBodyDesc.fixed():R.RigidBodyDesc.dynamic().setCanSleep(false).setCcdEnabled(true)
      desc.setTranslation(...spec.p)
      if(spec.q)desc.setRotation(quat(spec.q))
      if(spec.v)desc.setLinvel(...spec.v)
      if(spec.w)desc.setAngvel(vec(spec.w))
      const body=this.world.createRigidBody(desc)
      const entry={spec,body,geometry,volume,area,colliders:[],material,density,deltaP:[...zero],external:[...zero]}
      this.bodies.set(spec.id,entry)
      if(area&&!spec.fixed)this.sheets.push(entry)
      for(const piece of colliders()){
        if(volume)piece.setDensity(density)
        piece.setFriction(material.friction).setRestitution(material.restitution)
          .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(0)
        if(area)(entry.colliderDescs??=[]).push(piece)
        const c=this.world.createCollider(piece,body)
        entry.colliders.push(c)
        this.owner.set(c.handle,spec.id)
      }
      const m=body.mass()
      check(m>0&&Number.isFinite(m)&&xyz(body.principalInertia()).every(x=>x>0&&Number.isFinite(x)),'质量或惯量无效 '+spec.id)
      check(Math.abs(m-expectedMass)/expectedMass<1e-4,'碰撞体质量与几何不符，超出当前求解精度 '+spec.id)
      entry.start=com(body)
    }
    initGroups(this)
    prepareMaterials(this)
    makeStores(this)
    this.initial=ledger(this).total
    this.world.updateSceneQueries()
  }
  linked(id){return this.joints.has(id)}
  part(id){
    const v=this.bodies.get(id)
    check(v,'没有此零件 '+id)
    return v
  }
  command(o){
    // The same entry point accepts live actions and commands queued in a
    // save. Validate their data before replacing a playable session.
    check(o&&typeof o.type==='string','缺少操作类型')
    switch(o.type){
      case 'impulse':case 'torqueImpulse':
        this.part(o.id)
        check(v3(o.vector)&&(!o.point||v3(o.point)),'冲量或作用点无效')
        break
      case 'attach':case 'detach':
        check(this.linkById.has(o.id),'没有此连接 '+o.id)
        break
      case 'activate':
        check(this.stores.has(o.id),'没有此储能单元 '+o.id)
        check(!this.stores.get(o.id).spec.sensor,'该储能单元由局部接触激活')
        break
      case 'control':check(this.controls.has(o.id),'没有此操作 '+o.id)
        check(typeof o.on==='boolean','控件输入缺少开合值')
        break
      case 'hold':check(this.design.fixture&&typeof o.on==='boolean','没有可用的台架或握持输入无效');break
      case 'pull':{
        const p=this.part(o.id).spec
        check(!p.fixed&&p.mount&&['remove','fit','stop'].includes(o.mode),'此件没有对应的牵引操作')
        break
      }
      case 'wear':check(typeof o.on==='boolean','磨损输入缺少开关值');break
      case 'grab':
        this.part(o.id)
        check(v3(o.point)&&v3(o.target),'抓取须指定实际局部点和目标')
        break
      case 'move':check(v3(o.target),'缺少指针目标');break
      case 'letGo':break
      default:throw Error('未知输入 '+o.type)
    }
    this.pending.push(structuredClone(o))
  }
  impulse(id,j,point,angular=false){
    const e=this.part(id),b=e.body
    const before=kinetic(rigidBody(b))
    if(angular)b.applyTorqueImpulse(vec(j),true)
    else{
      if(point)b.applyImpulseAtPoint(vec(j),vec(point),true)
      else b.applyImpulse(vec(j),true)
      e.external=add(e.external,j)
    }
    this.work+=kinetic(rigidBody(b))-before
  }
  input(o){
    if(o.type==='impulse'||o.type==='torqueImpulse'){
      const b=this.part(o.id).body
      this.impulse(o.id,o.vector,o.point?localToWorld(b,o.point):null,o.type==='torqueImpulse')
    }else if(o.type==='detach'||o.type==='attach'){
      const l=this.linkById.get(o.id)
      const before=strainEnergy(this,l)
      if(o.type==='attach'&&this.seams.get(o.id)?.broken)this.changes.push({type:'broken',id:o.id})
      else alterLink(this,o)
      const cost=strainEnergy(this,l)-before
      if(cost>0)this.work+=cost
      if(cost<0)this.loss.removed-=cost
    }
    else if(o.type==='activate')activate(this,o.id)
    else if(o.type==='wear')this.wear=!!o.on
    else if(o.type==='pull'||o.type==='hold')inputTool(this,o)
    else inputDevice(this,o)
  }
  step(n=1){
    check(Number.isSafeInteger(n)&&n>=0,'步数必须为非负整数')
    for(let k=0;k<n;k++)this.advance()
    return this
  }
  advance(){
    this.changes=[]
    for(const e of this.bodies.values()){
      e.before=xyz(e.body.linvel())
      e.external=[...zero]
    }
    for(const o of this.pending){
      this.input(o)
      this.log.push({tick:this.tick,cmd:o})
    }
    this.pending=[]
    // Keep input timestamps fixed. Subdivide only the numerical integration
    // near closing surfaces, preserving the entire time interval and all contacts.
    this.jointMeter.clear()
    let count=flexIntervals(this)
    // A breakable load port may separate before its work interval ends.
    // Observe the intermediate solve, at both 240 and 480 Hz, instead of
    // submitting the entire interval's available work before checking it.
    for(const {spec:s,state} of this.stores.values()){
      if(state.status==='active'&&s.duration&&s.link&&this.linkById.get(s.link).tear)
        count=Math.max(count,Math.ceil(2*this.dt/s.duration))
    }
    if(this.design.fixture?.relay)this.previousContacts=this.contacts
    this.contacts=[]
    this.intervals=0
    for(let n=0;n<count;n++)this.integrate(this.dt/count)
    this.world.timestep=this.dt
    if(this.tool)finishTool(this)
    this.tick++
    for(const e of this.bodies.values()){
      e.deltaP=mul(sub(xyz(e.body.linvel()),e.before),e.body.mass())
    }
  }
  integrate(span){
    let left=span
    // A microsecond tail turns a finite joint position error into a large
    // velocity bias. Merge short remainders with their neighbour. All time
    // is integrated, including the tail. CCD still uses its own time of impact.
    const burst={step:span},resolution=span/64
    while(left>0){
      let h=Math.min(nextImpact(this,Math.min(left,burst.step),burst),burst.step)
      if(h<resolution)h=resolution
      if(left-h<resolution)h=left
      this.world.timestep=h
      drive(this,h)
      loadMaterials(this,h)
      const ports=startPorts(this,h)
      sweepMode(this,h)
      this.world.step(this.events)
      endPorts(this,ports)
      finishForces(this,h)
      const loads=this.sample()
      measureJoints(this)
      finishMaterials(this,loads,h)
      detect(this,loads,h)
      this.contacts.push(...loads)
      left-=h
      this.intervals++
    }
  }
  sample(){
    const loads=new Map()
    this.sensorPoints=new Map()
    const key=(a,b)=>a<b?a+'|'+b:b+'|'+a
    // Force events describe solved contacts. The refreshed narrow phase can already
    // contain a different set of points by the end of this step.
    this.events.drainContactForceEvents(ev=>{
      const a=ev.collider1(),b=ev.collider2(),k=key(a,b)
      const v=ev.raw,normalImpulse=v.work_meter(0)
      if(!normalImpulse)return
      const first=this.owner.get(a),second=this.owner.get(b)
      if(this.sensors.has(first)||this.sensors.has(second)){
        const points=v.face_meter()
        for(const [on,other,sign] of [[first,second,1],[second,first,-1]]){
          if(!this.sensors.has(on))continue
          if(!this.sensorPoints.has(on))this.sensorPoints.set(on,[])
          this.sensorPoints.get(on).push({other,sign,points})
        }
      }
      const r=this.design.fixture?.relay
      const old=loads.get(k)
      if(old){
        old.normalImpulse+=normalImpulse
        old.normalLoss+=v.work_meter(1)
        old.slipLoss+=v.work_meter(2)
        old.tangentImpulse+=v.work_meter(3)
      }else{
        // Rapier solves at the midpoint between the surface witnesses. The
        // two picked surfaces are separated by signed distance along n.
        const normal=xyz(ev.maxForceDirection()),site=[v.work_meter(4),v.work_meter(5),v.work_meter(6)]
        const half=mul(normal,v.work_meter(7)/2)
        loads.set(k,{a:this.owner.get(a),b:this.owner.get(b),normalImpulse,
          normalLoss:v.work_meter(1),slipLoss:v.work_meter(2),tangentImpulse:v.work_meter(3),
          normal,point:sub(site,half),pointB:add(site,half),site,penetration:0})
      }
      if(r?.pickup&&(r.a===first&&r.b===second||r.b===first&&r.a===second)){
        const data=v.loaded_points(),record=loads.get(k)
        const impulse=record.pickupImpulse??=[0,0,0]
        // Net normal impulse on the second fixture member, in the world frame.
        const sign=r.a===first?1:-1
        for(let i=0;i<data.length;i+=8)
          for(let j=0;j<3;j++)impulse[j]+=sign*data[i+7]*data[i+3+j]
      }
    })
    if(this.sheets.length&&this.world.narrowPhase.raw.surface_contacts){
      const points=this.world.narrowPhase.raw.surface_contacts()
      for(let i=0;i<points.length;i+=11){
        const h=points[i],h2=points[i+1],d=points[i+2],k=key(h,h2)
        if(d>0&&!loads.has(k))continue
        const rec=loads.get(k)??{a:this.owner.get(h),b:this.owner.get(h2),normalImpulse:0,
          normal:[points[i+8],points[i+9],points[i+10]],penetration:0}
        if(!rec.point||-d>rec.penetration){
          if(!rec.normalImpulse)rec.point=localToWorld(this.world.getCollider(h),points.subarray(i+5,i+8))
          rec.penetration=Math.max(0,-d)
          rec.features=[points[i+3],points[i+4]]
        }
        loads.set(k,rec)
      }
      return [...loads.values()]
    }
    for(const [h,a] of this.owner){
      const c=this.world.getCollider(h)
      this.world.contactPairsWith(c,c2=>{
        const h2=c2.handle
        if(h2<=h)return
        const k=key(h,h2),b=this.owner.get(h2)
        this.world.contactPair(c,c2,(man,flip)=>{
          for(let i=0;i<man.numContacts();i++){
            const dist=man.contactDist(i)
            if(dist>0&&!loads.has(k))continue
            const rec=loads.get(k)??{a,b,normalImpulse:0,point:null,normal:xyz(man.normal()),penetration:0}
            if(!rec.point||-dist>rec.penetration){
              const pt=flip?man.localContactPoint2(i):man.localContactPoint1(i)
              if(pt&&!rec.normalImpulse)rec.point=localToWorld(c,xyz(pt))
              rec.penetration=Math.max(0,-dist)
              rec.features=[man.subshape1(),man.subshape2()]
            }
            loads.set(k,rec)
          }
        })
      })
    }
    return [...loads.values()]
  }
  state(e){
    const {body:b,spec}=e
    return {id:spec.id,p:xyz(b.translation()),q:xyzw(b.rotation()),com:com(b),v:xyz(b.linvel()),w:xyz(b.angvel()),mass:b.mass(),kinetic:kinetic(b),surface:{...e.surface,temperatureRise:e.material.specificHeat?e.surface.heat/(e.material.specificHeat*b.mass()):null}}
  }
  snapshot(){
    const parts=[...this.bodies.values()].map(e=>this.state(e))
    const stores=[...this.stores.values()].map(s=>({...s.state}))
    return {tick:this.tick,time:this.time,parts,stores,...(this.pulses.size?{pulses:structuredClone([...this.pulses])}:{}),...(this.relay?{relay:{...this.relay}}:{}),...(this.design.fixture?toolState(this):{}),energy:ledger(this,parts),numerical:{...this.numerical},
      intervals:this.intervals??0,pressed:[...this.pressing].map(([id,keys])=>[id,[...keys]]),transfers:jointReadings(this),links:[...this.joints.keys()],hands:structuredClone([...this.hands.values()]),wear:this.wear,bends:structuredClone([...this.bends]),seams:structuredClone([...this.seams]),loss:{...this.loss},contacts:structuredClone(this.contacts),changes:structuredClone(this.changes)}
  }
  inspect(id){
    const e=this.part(id),s=this.state(e)
    const contacts=this.contacts.filter(c=>c.a===id||c.b===id)
    const normalImpulse=contacts.reduce((t,c)=>t+c.normalImpulse,0)
    const penetration=contacts.reduce((t,c)=>Math.max(t,c.penetration),0)
    const reaction=normalImpulse||e.spec.fixed?null:sub(sub(e.deltaP,e.external),this.tick?mul(this.design.gravity,s.mass*this.dt):zero)
    return {...s,displacement:sub(s.com,e.start),deltaP:[...e.deltaP],contacts:structuredClone(contacts),normalImpulse,penetration,reaction,...linkInfo(this,e,contacts)}
  }
  save({design=true}={}){
    return structuredClone({version:1,...(design?{design:this.design}:{}),dt:this.dt,tick:this.tick,log:this.log,pending:this.pending,checkpoint:this.snapshot()})
  }
  dispose(){
    for(const e of this.bodies.values())e.geometry.dispose()
    this.bodies.clear()
    this.events.free()
    this.world.free()
  }
}

// Restore by replaying the recorded causes. No write of poses, old constraints
// or post-fracture flags. Compare the actual checkpoint before accepting it.
export async function restoreLab(save,{observe,yieldToUI}={}){
  check(save.version===1&&Number.isSafeInteger(save.tick)&&save.tick>=0&&Array.isArray(save.log),'试验记录格式无效')
  const lab=await createLab(save.design,{dt:save.dt})
  try{
    let i=0
    const log=save.log
    observe?.(lab)
    while(lab.tick<save.tick){
      while(i<log.length&&log[i].tick===lab.tick)lab.command(log[i++].cmd)
      lab.step()
      observe?.(lab)
      if(yieldToUI&&lab.tick%120===0)await yieldToUI(lab.tick,save.tick)
    }
    check(i===log.length,'试验输入的时刻或顺序无效')
    for(const cmd of save.pending??[])lab.command(cmd)
    if(save.checkpoint){
      const key=mismatch(lab.snapshot(),save.checkpoint)
      check(!key,'记录与当前求解结果不符，第 '+save.tick+' 步的 '+key+' 已变化。已保留原试验。')
    }
    return lab
  }catch(error){lab.dispose();throw error}
}
