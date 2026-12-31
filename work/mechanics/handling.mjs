// A removable bench grip and a finite external hand. All movement is integrated
// by the normal solver. Neither the target nor the grip becomes a rigid joint.
import {Quaternion,Vector3} from 'three'
import R from './native/solver.mjs'
import {linkError} from './links.mjs'
import {vec,quat,add,sub,mul,norm,dot,cross,unit,zero,identity,xyz,xyzw,rotate,inv,com,at,localToWorld,check,angularMobility} from './math.mjs'

const rotation=e=>xyzw(e.body.rotation())
const start=e=>e.spec.q??identity
const product=(a,b)=>new Quaternion(...a).multiply(new Quaternion(...b)).normalize().toArray()
function turn(to,from){
  const q=product(to,inv(from)),s=norm(q.slice(0,3))
  return s?mul(q,2*Math.atan2(s,Math.abs(q[3]))*(q[3]<0?-1:1)/s):zero
}

// Follow live connections, never a static group name. A spring reaching across
// the extraction boundary must let go of just its moving terminal.
function members(lab,id,rigid){
  const group=new Set([id])
  let size
  do{
    size=group.size
    for(const l of lab.design.links){
      if(!lab.linked(l.id))continue
      if(rigid){
        if(l.type!=='fixed')continue
        if(group.has(l.a))group.add(l.b)
        if(group.has(l.b))group.add(l.a)
      }else if(group.has(l.a)&&!group.has(l.b)){
        const m=lab.part(l.b).spec.mount
        if(!m?.links.includes(l.id))continue
        if(m.links.every(k=>!lab.linked(k)||group.has(lab.linkById.get(k).a)))group.add(l.b)
      }
    }
  }while(size!==group.size)
  return group
}

function activeVertices(e,scan){
  if(e.spec.shape.type==='sheet'){
    for(const m of e.spec.shape.meshes)if(!m.nonSolid)scan(m.vertices)
  }else scan(e.geometry.attributes.position.array)
}

// Project the original shapes onto the requested withdrawal direction. The
// clearance is only a target for the hand, never a contact exclusion.
function extent(e,n){
  const axis=rotate(inv(start(e)),n),origin=dot(e.spec.p,n)
  let min=Infinity,max=-Infinity
  const scan=v=>{
    for(let i=0;i<v.length;i+=3){
      const x=origin+axis[0]*v[i]+axis[1]*v[i+1]+axis[2]*v[i+2]
      min=Math.min(min,x);max=Math.max(max,x)
    }
  }
  activeVertices(e,scan)
  return [min,max]
}
const axes=[[1,0,0],[0,1,0],[0,0,1]]
function withdrawal(lab,e,group){
  const m=e.spec.mount
  if(!m.ends.length)return {direction:unit(m.direction??axes[2]),travel:m.travel??.1}
  const moving=[...group].map(id=>lab.part(id))
  const supports=m.ends.map(k=>lab.part(k))
  const basis=start(supports[0])
  const bounds=b=>axes.map(axis=>extent(b,rotate(basis,axis)))
  // Estimate the least covered support face. Neighbours with overlapping
  // initial bounds participate too. A projection is not a path guarantee.
  const box=moving.map(bounds)
  const fixed=supports.map(bounds)
  if(!m.direction)for(const b of lab.bodies.values()){
    if(group.has(b.spec.id)||supports.includes(b))continue
    const rect=bounds(b)
    if(box.some(t=>rect.every(([a,z],i)=>a<=t[i][1]&&z>=t[i][0])))fixed.push(rect)
  }
  let depth=Infinity,direction
  if(m.direction){
    direction=unit(m.direction)
    const n=rotate(basis,direction)
    depth=Math.max(...supports.map(b=>extent(b,n)[1]))-Math.min(...moving.map(b=>extent(b,n)[0]))
  }else for(const [i,n] of axes.entries())for(const s of [1,-1]){
    const back=Math.min(...box.map(b=>s*b[i][s===1?0:1]))
    const front=Math.max(...fixed.map(b=>s*b[i][s===1?1:0]))
    if(front-back<depth){depth=front-back;direction=mul(n,s)}
  }
  return {direction,travel:Math.max(.02,depth+.01,m.travel??0)}
}
function finish(lab,result){
  const {id,mode,phase,offset,angle,lastContact}=lab.tool
  lab.changes.push({type:'tool',id,mode,phase,result,offset,angle,lastContact})
  lab.tool=null
}
export function inputTool(lab,o){
  const fixture=lab.design.fixture
  if(o.type==='hold'){
    check(fixture&&typeof o.on==='boolean','缺少工作台握持声明')
    if(o.on&&lab.tool?.id===fixture.body)finish(lab,'stop')
    lab.held=o.on
    return
  }
  const {id,mode}=o
  if(mode==='stop'){
    if(lab.tool?.id===id)finish(lab,'stop')
    return
  }
  const e=lab.part(id),m=e.spec.mount
  check(m&&!e.spec.fixed&&(mode==='remove'||mode==='fit'),'无效的装配工具操作')
  if(lab.tool)finish(lab,'stop')
  if(id===fixture?.body)lab.held=false
  const group=members(lab,id,false)
  const {direction,travel}=withdrawal(lab,e,group)
  const cuts=lab.toolCuts??=new Map()
  if(mode==='remove'){
    lab.releasePoints?.delete(id)
    const released=cuts.get(id)??new Set()
    for(const l of lab.design.links){
      if(!lab.linked(l.id))continue
      // A bench pad is a separate operator attachment, on either endpoint.
      // It must not become a return edge of the piece it used to support.
      if(fixture?.pads?.includes(l.id)){
        if(group.has(l.a)!==group.has(l.b))lab.input({type:'detach',id:l.id})
        continue
      }
      const crossing=l.type==='spring'&&group.has(l.a)&&!group.has(l.b)&&lab.part(l.b).spec.mount?.links.includes(l.id)
      if(!m.links.includes(l.id)&&!crossing)continue
      if(crossing)released.add(l.id)
      lab.input({type:'detach',id:l.id})
    }
    cuts.set(id,released)
  }
  // If the other terminal was independently released later the spring is
  // itself a loose part. Returning its former support must not retrieve it.
  const edges=[...m.links]
  for(const k of cuts.get(id)??[]){
    const l=lab.linkById.get(k)
    if(group.has(l.a)&&lab.part(l.b).spec.mount.links.some(j=>j!==k&&lab.linked(j)))edges.push(k)
  }
  const phase=mode==='remove'?'remove':'approach'
  lab.tool={id,mode,phase,direction,travel,edges,since:lab.tick,progress:lab.tick,best:null,aux:[]}
  if(mode==='fit'){
    if(onSegment(lab,e,group,lab.tool)){
      lab.tool.phase='seat'
      measure(e,lab.tool,target(lab,e,lab.tool))
      trySeat(lab,e,lab.tool)
    }else corner(lab,e,group,lab.tool)
  }
}

// Retrace a partial pull from the actual pose relative to the live support.
// Use the existing approach capture radius for path selection only. A landed
// load or a piece already past the withdrawal point must take the outer route.
function onSegment(lab,e,group,tool){
  const {a,p}=target(lab,e,{...tool,phase:'seat'})
  const delta=sub(xyz(e.body.translation()),p)
  const n=a?rotate(rotation(a),tool.direction):tool.direction
  const along=Math.max(0,dot(delta,n))
  if(along>=tool.travel-.001||norm(sub(delta,mul(n,along)))>.001)return false
  return !lab.contacts.some(c=>c.normalImpulse>0&&(
    group.has(c.a)&&lab.part(c.b).spec.fixed||group.has(c.b)&&lab.part(c.a).spec.fixed))
}

// The sphere only advises the hand. It is never added to the world.
function forecast(lab,group,from){
  let radius=0
  for(const id of group){
    const part=lab.part(id),q=inv(rotation(part))
    const origin=rotate(q,sub(from,xyz(part.body.translation())))
    activeVertices(part,v=>{
      for(let i=0;i<v.length;i+=3)
        radius=Math.max(radius,Math.hypot(v[i]-origin[0],v[i+1]-origin[1],v[i+2]-origin[2]))
    })
  }
  const ball=new R.Ball(radius),obstacles=[],fixed=[],moving=[]
  for(const [id,b] of lab.bodies)if(!group.has(id)){
    obstacles.push(...b.colliders)
    if(b.spec.fixed)fixed.push(...b.colliders)
    else moving.push(...b.colliders)
  }
  const clear=(x,y,drop=false)=>{
    const start=vec(x),delta=vec(sub(y,x)),still=vec(zero),q=quat(identity)
    return !(drop?moving:obstacles).some(c=>c.castShape(still,ball,start,q,delta,0,1,drop))
  }
  return {radius,clear,fixed}
}

// Look down the gravity vector only if there is a fixed support surface.
// One side move is possible only after actual release from the assembly.
function aside(lab,e,group,goal){
  if(!goal.a||!lab.held||!norm(lab.design.gravity))return
  const p=goal.p,down=unit(lab.design.gravity)
  const {radius,clear,fixed}=forecast(lab,group,xyz(e.body.translation()))
  if(!fixed.length||!radius)return
  const reach=Math.max(...[...lab.bodies.values()].filter(b=>b.spec.fixed).map(b=>extent(b,down)[1]))
  const depth=x=>{
    const ray=new R.Ray(vec(x),vec(down)),range=reach-dot(down,x)
    if(range<=0)return 0
    const hits=fixed.map(c=>c.castRay(ray,range,true)).filter(t=>t>0)
    return hits.length?Math.min(...hits)-radius:0
  }
  const drop=depth(p)
  if(drop<=0||clear(p,add(p,mul(down,drop)),true))return
  for(let len=2*radius;len<=drop;len*=2)for(const n of axes){
    const u=sub(n,mul(down,dot(n,down)))
    if(!norm(u))continue
    for(const side of [1,-1]){
      const offset=mul(unit(u),side*len),x=add(p,offset),available=depth(x)
      if(available>0&&clear(p,x)&&clear(x,add(x,mul(down,available)),true))
        return rotate(inv(rotation(goal.a)),offset)
    }
  }
}

function corner(lab,e,group,tool){
  const {a,p}=target(lab,e,tool)
  if(!a)return
  const from=xyz(e.body.translation()),delta=sub(p,from)
  if(norm(delta)<=tool.travel)return
  const {clear}=forecast(lab,group,from)
  const recorded=lab.releasePoints?.get(tool.id)
  if(recorded){
    const x=add(p,rotate(rotation(a),recorded))
    if(clear(from,x)&&clear(p,x)){tool.via=recorded;return}
  }
  if(clear(from,p))return
  const candidates=[]
  for(const n of axes){
    const step=mul(n,dot(delta,n))
    if(!norm(step)||!norm(sub(delta,step)))continue
    candidates.push(add(from,step),sub(p,step))
  }
  const distance=x=>norm(sub(from,x))+norm(sub(p,x))
  const via=candidates.sort((x,y)=>distance(x)-distance(y)).find(x=>clear(from,x)&&clear(p,x))
  if(via)tool.via=rotate(inv(rotation(a)),sub(via,p))
}

const mid=(a,b)=>mul(add(a,b),.5)
function springPoint(lab,l){
  const a=lab.part(l.a).body,b=lab.part(l.b).body
  const point=localToWorld(b,l.pb),seat=localToWorld(a,l.pa)
  const r=sub(point,seat),target=l.rest&&norm(r)?add(seat,mul(unit(r),l.rest)):seat
  return {b,point,target,speed:at(a,seat)}
}
// Use both actual support points. Align their line by the shortest turn
// and keep its axial spin.
function flexible(lab,e){
  const [l,r]=e.spec.mount.links.map(k=>lab.linkById.get(k))
  const x=springPoint(lab,l),y=springPoint(lab,r)
  const center=mid(x.target,y.target),v=mid(x.speed,y.speed)
  const from=sub(y.point,x.point),to=sub(y.target,x.target)
  let q=rotation(e),w=xyz(e.body.angvel())
  if(norm(from)&&norm(to)){
    const axis=unit(to)
    const delta=new Quaternion().setFromUnitVectors(new Vector3(...unit(from)),new Vector3(...axis))
    q=product(delta.toArray(),q)
    w=add(mul(axis,dot(w,axis)),mul(cross(axis,sub(y.speed,x.speed)),1/norm(to)))
  }
  const p=sub(center,rotate(q,mid(l.pb,r.pb)))
  return {a:lab.part(l.a),p,q,center,v,w}
}

// The mounted transform is expressed in the current support's frame. A
// bearing aligns its two axes without imposing an arbitrary twist.
function target(lab,e,tool){
  const m=e.spec.mount
  if(tool?.phase==='seat'&&m.kind==='S'&&m.links.length===2)return flexible(lab,e)
  const a=tool&&m.ends.length?lab.part(m.ends[0]):null
  const base=a?product(rotation(a),inv(start(a))):identity
  let q=product(base,start(e))
  let p=a?add(xyz(a.body.translation()),rotate(base,sub(e.spec.p,a.spec.p))):e.spec.p
  const axis=tool&&m.links.length?lab.linkById.get(m.links[0]):null
  if(a&&(axis?.type==='hinge'||axis?.type==='cylinder')){
    const from=rotate(rotation(e),axis.axis),to=rotate(rotation(a),axis.axis)
    const delta=new Quaternion().setFromUnitVectors(new Vector3(...from).normalize(),new Vector3(...to).normalize())
    q=product(delta.toArray(),rotation(e))
    p=sub(localToWorld(a.body,axis.pa),rotate(q,axis.pb))
  }
  if(tool&&tool.phase!=='seat')p=add(p,mul(a?rotate(rotation(a),tool.direction):tool.direction,tool.travel))
  if(tool?.via)p=add(p,rotate(rotation(a),tool.via))
  return {a,p,q}
}

// Parallel-axis theorem for the current rigid island. Live bearings, springs
// and contact-only neighbours transmit their own loads through the solver.
function island(lab,id){
  const bodies=[...members(lab,id,true)].map(k=>lab.part(k).body)
  let mass=0,center=zero,speed=zero
  for(const b of bodies){
    const m=b.mass()
    mass+=m
    center=add(center,mul(com(b),m))
    speed=add(speed,mul(xyz(b.linvel()),m))
  }
  return {mass,center:mul(center,1/mass),speed:mul(speed,1/mass),bodies}
}
function moment(group,acc){
  let sum=zero
  for(const b of group.bodies){
    const t=b.effectiveAngularInertia(),[x,y,z]=acc
    const local=[t.m11*x+t.m12*y+t.m13*z,t.m21*x+t.m22*y+t.m23*z,t.m31*x+t.m32*y+t.m33*z]
    const r=sub(com(b),group.center)
    sum=add(sum,add(local,mul(cross(r,cross(acc,r)),b.mass())))
  }
  return sum
}
const limited=(v,max)=>mul(v,1/Math.hypot(1,norm(v)/max))
function apply(lab,dt,loads,id,tool){
  const e=lab.part(id),b=e.body,group=island(lab,id)
  const {a,p,q,center,v,w:spin}=target(lab,e,tool)
  const point=tool?e.spec.mount.point:lab.design.fixture.point
  const grip=point?localToWorld(b,point):com(b)
  const r=rotate(inv(rotation(e)),sub(group.center,xyz(b.translation())))
  const goal=add(p,rotate(q,r))
  const dv=sub(center?add(v,cross(spin,sub(goal,center))):a?at(a.body,goal):zero,group.speed)
  const dw=sub(spin??(a?xyz(a.body.angvel()):zero),xyz(b.angvel()))
  // Game hand parameters in SI. Smooth effort limits act on the applied
  // wrench only. The weight support passes through the same force budget.
  const w=45,damping=2*w,scale=1/(1+damping*dt+w*w*dt*dt)
  const response=(x,v,cap)=>mul(add(limited(mul(x,w*w),cap),mul(v,damping)),scale)
  const accel=response(sub(goal,group.center),dv,36)
  const alpha=response(turn(q,rotation(e)),dw,360)
  const force=limited(mul(sub(accel,lab.design.gravity),group.mass),160)
  const torque=limited(add(moment(group,alpha),cross(sub(group.center,grip),force)),16)
  if(tool){
    tool.aux=[]
    if(tool.phase==='seat')for(const key of tool.edges){
      const l=lab.linkById.get(key)
      if(l.type!=='spring'||l.b===id||lab.linked(key))continue
      const {b,point,target,speed}=springPoint(lab,l)
      const accel=response(sub(target,point),sub(speed,at(b,point)),36)
      const arm=sub(point,com(b))
      const invMass=b.invMass()+(norm(accel)?angularMobility(b,cross(arm,unit(accel))):0)
      // Endpoint mobility governs acceleration. Weight is shared by the two
      // supports according to the centre of mass between them.
      const other=lab.part(l.b).spec.mount.links.find(k=>lab.linked(k))
      if(!other)continue
      const end=localToWorld(b,lab.linkById.get(other).pb),span=sub(point,end)
      const fraction=dot(span,span)?Math.min(1,Math.max(0,dot(sub(com(b),end),span)/dot(span,span))):.5
      const assisting=sub(mul(accel,1/invMass),mul(lab.design.gravity,b.mass()*fraction))
      tool.aux.push({id:l.b,link:key,support:l.a,grip:point,target,force:assisting})
    }
    const total=tool.aux.reduce((s,t)=>s+norm(t.force),norm(force))
    const share=total>160?160/total:1
    for(const t of tool.aux){
      t.force=mul(t.force,share)
      loads.push([t.id,t.force,t.grip,false])
    }
    Object.assign(tool,{grip,force:mul(force,share),torque,mass:group.mass})
  }
  loads.push([id,tool?tool.force:force,grip,false],[id,torque,null,true])
}
export function toolLoads(lab,dt,loads){
  if(lab.held)apply(lab,dt,loads,lab.design.fixture.body,null)
  if(lab.tool)apply(lab,dt,loads,lab.tool.id,lab.tool)
}

function measure(e,t,goal){
  t.offset=norm(sub(goal.p,xyz(e.body.translation())))
  t.angle=norm(turn(goal.q,rotation(e)))
}

// The same physical sockets are checked on input and after integration.
// A nearby loose assembly can leave alignment during its next free step.
function trySeat(lab,e,t){
  // A spring end has a distance socket only. Both real socket distances
  // must pass together, including a terminal that is still attached.
  const pair=e.spec.mount.kind==='S'&&e.spec.mount.links.length===2
  if(pair){t.offset=0;t.angle=0}
  for(const k of t.edges){
    if(lab.linked(k)&&!pair)continue
    const l=lab.linkById.get(k)
    if(l.type==='spring'&&l.b!==t.id&&!lab.part(l.b).spec.mount.links.some(j=>lab.linked(j)))
      return finish(lab,'stop')
    const err=linkError(lab,l)
    t.offset=Math.max(t.offset,err.offset)
    t.angle=Math.max(t.angle,err.angle)
  }
  if(t.offset<=1e-4&&t.angle<=.001){
    if(t.edges.some(k=>lab.seams.get(k)?.broken))return finish(lab,'stop')
    for(const k of t.edges)if(!lab.linked(k))lab.input({type:'attach',id:k})
    if(t.id===lab.design.fixture?.body)lab.held=true
    lab.releasePoints?.delete(t.id)
    lab.toolCuts.delete(t.id)
    return finish(lab,'fitted')
  }
}

export function finishTool(lab){
  const t=lab.tool
  if(!t)return
  const e=lab.part(t.id),goal=target(lab,e,t)
  measure(e,t,goal)
  const group=members(lab,t.id,false)
  for(const c of lab.contacts){
    if(c.normalImpulse>0&&group.has(c.a)!==group.has(c.b))
      t.lastContact={tick:lab.tick+1,a:c.a,b:c.b,impulse:c.normalImpulse}
  }
  const fitting=t.mode==='fit'
  if(t.phase==='approach'){
    if(t.offset<=.001&&t.angle<=.001){
      if(t.via){
        lab.changes.push({type:'waypoint',id:t.id,offset:t.offset,angle:t.angle})
        delete t.via;t.best=null;t.progress=lab.tick+1
        return
      }
      t.phase='seat';t.best=null;t.progress=lab.tick+1
      lab.changes.push({type:'approach',id:t.id,offset:t.offset,angle:t.angle})
      return
    }
  }else if(fitting){
    trySeat(lab,e,t)
    if(!lab.tool)return
  }else if(t.offset<=.001&&t.lastContact?.tick!==lab.tick+1){
    if(!t.via){
      const via=aside(lab,e,group,goal)
      if(via){
        t.via=via;t.best=null;t.progress=lab.tick+1
        lab.changes.push({type:'clearance',id:t.id,via})
        return
      }
    }else (lab.releasePoints??=new Map()).set(t.id,t.via)
    return finish(lab,'separated')
  }
  // An operator gives up after a second without progress. This only releases
  // the external tool. No body's pose, motion, contact or link is corrected.
  const error=t.offset+(fitting ? .03*t.angle : 0)
  if(t.best===null||error<t.best-1e-6){t.best=error;t.progress=lab.tick+1}
  if((lab.tick+1-t.progress)*lab.dt>=1)
    finish(lab,t.lastContact&&(lab.tick+1-t.lastContact.tick)*lab.dt<.2?'blocked':'stop')
}

export function toolState(lab){
  return {tool:structuredClone(lab.tool??null),held:!!lab.held}
}
