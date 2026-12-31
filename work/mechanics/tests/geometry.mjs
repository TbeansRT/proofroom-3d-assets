import assert from 'node:assert/strict'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import * as T from 'three'
import R from '../native/solver.mjs'
import {makeShape} from '../geometry.mjs'

await R.init()
const output = new URL('../evidence/geometry/',import.meta.url)
mkdirSync(output,{recursive:true})
const digest = () => createHash('sha256').update(readFileSync(new URL('../geometry.mjs',import.meta.url))).digest('hex')
const record = {source:digest(),rapier:R.version(),three:T.REVISION,rejected:[],properties:[],probes:[],points:[],runs:[]}
const write = (file,data) => writeFileSync(new URL(file,output),JSON.stringify(data)+'\n')
const xyz = v => [v.x,v.y,v.z]
const V = (x=0,y=0,z=0) => new T.Vector3(x,y,z)
const asV = v => V().copy(v)
const near = (a,b,tol=1e-6) => assert.ok(Math.abs(a-b) <= tol, a+' vs '+b+' ± '+tol)
const rect = (a,b,c,d) => [[a,c],[b,c],[b,d],[a,d]]
const shape = {type:'plate',depth:.035,outline:[[-.3,-.2],[.3,-.2],[.3,.06],[.21,.06],[.21,.2],[-.3,.2]],
  holes:[rect(-.18,-.08,-.07,.07),rect(.05,.15,-.07,.07)]}
const moved = {...shape,holes:[rect(-.08,.02,-.07,.07),shape.holes[1]]}
const reverse = {...shape,outline:shape.outline.toReversed(),holes:shape.holes.map(h=>h.toReversed())}
const makeWorld = () => new R.World(V())

function reject() {
  const bad = [null,{}, {type:'box',size:[1,2]}, {type:'box',size:[1,-1,1]}, {type:'ball',radius:NaN},
    {type:'ball',radius:0}, {type:'cylinder',radius:.02,depth:Infinity}, {...shape,depth:-.1}, {...shape,depth:0},
    {...shape,outline:[]}, {...shape,outline:[[0,0],[1,1],[0,1],[1,0]]}, {...shape,outline:[[0,0],[1,0],[.5,0],[1,1]]},
    {...shape,outline:[[0,0],[1,0],[1,0],[0,1]]}, {...shape,outline:[[0,1],[1,1],[1,undefined]]},
    {...shape,holes:null}, {...shape,holes:[[]]}, {...shape,holes:[rect(-.05,.05,-.3,.1)]},
    {...shape,holes:[rect(.24,.25,.1,.12)]}, {...shape,holes:[rect(.19,.22,.05,.09)]},
    {...shape,holes:[rect(-.3,-.24,.01,.08)]}, {...shape,holes:[shape.holes[0],rect(-.16,-.1,-.05,.05)]},
    {...shape,holes:[shape.holes[0],rect(-.08,.03,-.03,.04)]}, {...shape,holes:[shape.holes[0],rect(-.09,.03,-.03,.04)]},
    {type:'box',size:[1,2,'1']}, {type:'ball',radius:true}, {type:'cylinder',radius:1,depth:null}, {...shape,depth:'0.1'},
    {...shape,holes:[[[null,0],[.01,0],[.02,.01]]]}, {...shape,outline:[['1',0],[1,1],[0,1]]},
    {...shape,holes:[shape.holes[0],shape.holes[0]]}]
  for (const input of bad) {
    assert.throws(()=>makeShape(input),err=>{
      record.rejected.push({input,error:err.message})
      return err instanceof RangeError
    })
  }
}

// Independent solid queries in asset coordinates, including a polygon winding test.
function pointIn(s, p) {
  if (s.type==='ball') return p.lengthSq()<=s.radius**2
  if (s.type==='box') return p.toArray().every((v,i)=>2*Math.abs(v)<=s.size[i])
  if (2*Math.abs(p.z)>s.depth) return false
  if (s.type==='cylinder') {
    for (let i=0;i<224;i++) {
      const theta = (2*i+1)*Math.PI/224
      if (p.x*Math.cos(theta)+p.y*Math.sin(theta)>s.radius*Math.cos(Math.PI/224)) return false
    }
    return true
  }
  const winding = ring => {
    let count = 0
    for (let i=0;i<ring.length;i++) {
      const [a,b] = ring[i], [c,d] = ring[(i+1)%ring.length]
      if ((b>p.y)!==(d>p.y) && a+(c-a)*(p.y-b)/(d-b)>p.x) count++
    }
    return count%2
  }
  return winding(s.outline)!==0 && !s.holes.some(winding)
}

function grid(spec,geometry,colliders) {
  const size = new T.Box3().setFromBufferAttribute(geometry.attributes.position).getSize(V())
  const row = {type:spec.type,checked:0,nativeMismatch:0}
  for (let i=-3;i<=3;i++) for (let j=-3;j<=3;j++) for (let k=-3;k<=3;k++) {
    const p = V(i,j,k).multiply(size).multiplyScalar(.19)
    const expected = pointIn(spec,p)
    const inside = colliders.some(c=>c.containsPoint(p))
    if (inside!==expected) {
      row.nativeMismatch++
      row.first ??= {p:p.toArray(),expected,inside}
    }
    row.checked++
  }
  record.points.push(row)
}

function mount(world,spec,density,p=V(),q=new T.Quaternion()) {
  const data = makeShape(spec)
  const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(...p).setRotation(q))
  const colliders = data.colliders().map(desc=>world.createCollider(desc.setDensity(density)
    .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS),body))
  return {...data,body,colliders}
}

// The plate is a rectangular blank minus the upper notch and two holes.
function rectangularReference(spec,rho) {
  const blocks = [rect(-.3,.3,-.2,.2),rect(.21,.3,.06,.2),...spec.holes].map((ring,i)=>{
    const [[x,y],,[u,v]] = ring
    return {x:(x+u)/2,y:(y+v)/2,w:Math.abs(u-x),h:Math.abs(v-y),m:(i?-1:1)*rho*spec.depth*Math.abs((u-x)*(v-y))}
  })
  const sum = f => blocks.reduce((s,b)=>s+f(b),0)
  const m = sum(b=>b.m), x = sum(b=>b.x*b.m)/m, y = sum(b=>b.y*b.m)/m
  const xx = sum(b=>b.m*(b.w**2/12+(b.x-x)**2)), yy = sum(b=>b.m*(b.h**2/12+(b.y-y)**2))
  const xy = -sum(b=>b.m*(b.x-x)*(b.y-y)), zz = m*spec.depth**2/12
  return {m,com:[x,y,0],inertia:[yy+zz,xy,0,xx+zz,0,xx+yy]}
}

function closed(mesh) {
  const edges = new Map(), points = mesh.attributes.position
  let volume = 0
  for (let i=0;i<points.count;i+=3) {
    const t = [0,1,2].map(k=>V().fromBufferAttribute(points,i+k))
    volume += t[0].dot(V().crossVectors(t[1],t[2]))/6
    assert.ok(new T.Triangle(...t).getArea()>0)
    for (const [j,p] of t.entries()) {
      const a = p.toArray(), b = t[(j+1)%3].toArray(), key = a+';'+b
      assert.ok(!edges.has(key),'duplicate edge '+key)
      edges.set(key,b+';'+a)
    }
  }
  for (const other of edges.values()) assert.ok(edges.has(other),'open edge '+other)
  return volume
}

function properties(spec,rho,reference) {
  const w = makeWorld(), source = structuredClone(spec)
  const {body,colliders,geometry,volume} = mount(w,spec,rho)
  assert.deepEqual(source,spec)
  const {m,com,inertia} = reference
  const actual = {m:body.mass(),com:xyz(body.localCom()),inertia:[...body.effectiveAngularInertia().elements]}
  record.properties.push({spec,rho,volume,pieces:colliders.length,actual,reference})
  grid(spec,geometry,colliders)
  near(volume,m/rho,1e-7)
  near(actual.m,m,m*2e-5)
  com.forEach((x,i)=>near(actual.com[i],x))
  inertia.forEach((x,i)=>near(actual.inertia[i],x,Math.max(...inertia)*2e-5))
  if (spec.type==='cylinder') {
    near(closed(geometry),volume,1e-10)
    assert.equal(colliders.length,1)
  } else if (spec.type==='plate') {
    near(closed(geometry),volume,1e-10)
    assert.ok(colliders.length<spec.outline.length+spec.holes.flat().length+2*spec.holes.length-2)
  }
  geometry.dispose()
  w.free()
}

function probes(spec) {
  const w = makeWorld(), {geometry,colliders} = mount(w,spec,400)
  const mesh = new T.Mesh(geometry)
  const parts = colliders.map(c=>{
    const g = new T.BufferGeometry()
    g.setAttribute('position',new T.BufferAttribute(c.vertices(),3))
    g.setIndex(new T.BufferAttribute(c.indices(),1))
    return new T.Mesh(g,mesh.material)
  })
  let count = 0, gap = 0
  const nativeRay = {limit:1e-5,maxGap:0,over:0}
  for (let i=0;i<60;i++) for (let j=0;j<40;j++) {
    const p = V((i-29.5)/100,(j-19.5)/100,0)
    const inside = !(p.x>.21 && p.y>.06) && !spec.holes.some(([[x,y],,[u,v]])=>p.x>x && p.x<u && p.y>y && p.y<v)
    const from = V(p.x,p.y,.25), n = V(0,0,-1)
    const ray = new T.Raycaster(from,n)
    const draw = ray.intersectObject(mesh), physics = ray.intersectObjects(parts)
    const casts = colliders.map(c=>c.castRay(new R.Ray(from,n),1,true)).filter(x=>x>=0)
    assert.equal(!!draw.length,inside,'visual '+p.toArray())
    assert.equal(!!physics.length,inside,'collision surface '+p.toArray())
    assert.equal(!!casts.length,inside,'ray '+p.toArray())
    assert.equal(colliders.some(c=>c.containsPoint(p)),inside,'point '+p.toArray())
    if (inside) {
      gap = Math.max(gap,Math.abs(draw[0].distance-physics[0].distance))
      const rayGap = Math.abs(draw[0].distance-Math.min(...casts))
      if (rayGap>nativeRay.limit) nativeRay.over++
      if (rayGap>nativeRay.maxGap) Object.assign(nativeRay,{maxGap:rayGap,from:from.toArray(),expected:draw[0].distance,got:Math.min(...casts)})
    }
    count++
  }
  const sphere = mount(w,{type:'ball',radius:.01},500,V(spec.holes[0][1][0]-.006,0,0))
  const depth = Math.max(...colliders.map(c=>-(c.contactCollider(sphere.colliders[0],0)?.distance??0)))
  record.probes.push({spec,count,gap,depth,nativeRay})
  near(depth,.004,5e-6)
  assert.ok(gap<1e-5)
  assert.equal(nativeRay.over,0,'原生射线命中距离超出 1e-5 m '+JSON.stringify(nativeRay))
  for (const part of parts) part.geometry.dispose()
  geometry.dispose()
  mesh.material.dispose()
  sphere.geometry.dispose()
  w.free()
}

function shot(spec,x,y,hit,density,angle,hz=240) {
  const w = makeWorld(), events = new R.EventQueue(true)
  w.timestep = 1/hz
  const q = new T.Quaternion().setFromAxisAngle(V(1,0,0),angle)
  const plate = mount(w,spec,density,V(),q)
  const block = mount(w,{type:'box',size:[.032,.032,.032]},900,V(x,y,.15).applyQuaternion(q),q)
  const p = V(0,0,-block.body.mass()).applyQuaternion(q)
  const sample = {spec,x,y,hit,density,angle,hz,p:p.toArray(),trace:[]}
  const peak = {force:0,depth:0,momentumError:0}
  const log = 'run-'+record.runs.length+'.json'
  record.runs.push({x,y,hit,density,angle,hz,log,peak})
  const bodyState = b => {
    const i = b.effectiveAngularInertia(), v = asV(b.linvel()), omega = asV(b.angvel())
    const inertia = new T.Matrix3().set(i.m11,i.m12,i.m13,i.m21,i.m22,i.m23,i.m31,i.m32,i.m33)
    const energy = (b.mass()*v.lengthSq()+omega.dot(omega.clone().applyMatrix3(inertia)))/2
    return {p:xyz(b.translation()),q:[...xyz(b.rotation()),b.rotation().w],v:v.toArray(),w:omega.toArray(),energy}
  }
  block.body.applyImpulse(p,true)
  for (let tick=1;tick<=hz*.375;tick++) {
    w.step(events)
    let force=0, depth=0
    events.drainContactForceEvents(e=>{force+=e.totalForceMagnitude()})
    for (const collider of plate.colliders) w.contactPair(collider,block.colliders[0],m=>{
      for (let k=0;k<m.numContacts();k++) depth = Math.max(depth,-m.contactDist(k))
    })
    const momentum = asV(block.body.linvel()).multiplyScalar(block.body.mass()).addScaledVector(plate.body.linvel(),plate.body.mass())
    peak.force = Math.max(peak.force,force)
    peak.depth = Math.max(peak.depth,depth)
    peak.momentumError = Math.max(peak.momentumError,momentum.sub(p).length()/p.length())
    sample.trace.push({tick,block:bodyState(block.body),plate:bodyState(plate.body),normalImpulse:force*w.timestep,depth})
  }
  const axis = V(0,0,1).applyQuaternion(q)
  const z = asV(block.body.translation()).dot(axis)
  const supportV = asV(plate.body.linvel()).dot(axis)
  Object.assign(record.runs.at(-1),{z,supportV})
  write(log,sample)
  assert.ok(peak.momentumError<.001)
  if (hit) assert.ok(peak.force>0 && supportV<0 && z>0)
  else {
    near(z,-.225,1e-5)
    assert.equal(peak.force,0)
    assert.equal(peak.depth,0)
    assert.equal(supportV,0)
  }
  events.free()
  block.geometry.dispose()
  plate.geometry.dispose()
  w.free()
}

try {
  reject()
  const rho = 400, r = .13, d = .07
  const mass = 4*Math.PI*r**3/3*rho, ballI = .4*mass*r*r
  properties({type:'ball',radius:r},rho,{m:mass,com:[0,0,0],inertia:[ballI,0,0,ballI,0,ballI]})
  const angle = 2*Math.PI/224
  const m = 112*r*r*Math.sin(angle)*d*rho, axial = m*r*r*(2+Math.cos(angle))/6
  const I = axial/2 + m*d*d/12
  record.cylinder = {segments:224,relativeVolumeError:m/(Math.PI*r*r*d*rho)-1,maxRadialError:r*(1-Math.cos(angle/2))}
  properties({type:'cylinder',radius:r,depth:d},rho,{m,com:[0,0,0],inertia:[I,0,0,I,0,axial]})
  properties({type:'box',size:[.1,.2,.3]},rho,{m:2.4,com:[0,0,0],inertia:[.026,0,0,.02,0,.01]})
  for (const spec of [shape,moved,reverse]) for (const density of [400,830])
    properties(spec,density,rectangularReference(spec,density))
  for (const spec of [shape,moved]) probes(spec)
  for (const [angle,density] of [[0,400],[Math.PI,400],[.63,830]]) {
    shot(shape,-.13,0,false,density,angle)
    shot(shape,.10,0,false,density,angle)
    shot(shape,.25,.12,false,density,angle)
    shot(shape,-.078,0,true,density,angle)
    shot(moved,-.13,0,true,density,angle)
    shot(moved,-.03,0,false,density,angle)
  }
  shot(shape,-.13,0,false,400,0,480)
  shot(shape,-.078,0,true,400,0,480)
  assert.equal(digest(),record.source)
  write('results.json',record)
  console.log('geometry OK',record.source,record.properties.length,'mass cases,',record.runs.length,'impulse runs,',record.rejected.length,'invalid shapes')
} catch (error) {
  write('failure-'+Date.now()+'.json',{...record,error:error.stack})
  throw error
}
