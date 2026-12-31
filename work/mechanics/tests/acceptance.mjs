// node work/mechanics/tests/acceptance.mjs [motion contact joints assembly hands replay energy]
// Synthetic SI apparatus. Initial poses are blueprint geometry; all later inputs go through command().
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {gzipSync} from 'node:zlib'
import {Quaternion, Vector3} from 'three'
import {createLab, restoreLab} from '../engine.mjs'

const groups = ['motion','contact','joints','assembly','hands','replay','energy']
const requested = process.argv.slice(2)
for (const group of requested) assert.ok(groups.includes(group), 'Unknown group '+group)
const root = fileURLToPath(new URL('../evidence/acceptance/', import.meta.url))
mkdirSync(root,{recursive:true})
const run = mkdtempSync(root+new Date().toISOString().replace(/[:.]/g,'-')+'-')
const sha = file => createHash('sha256').update(readFileSync(new URL(file,import.meta.url))).digest('hex')
const sources=['acceptance.mjs','../engine.mjs','../geometry.mjs','../math.mjs','../blueprint.mjs',
  '../links.mjs','../inputs.mjs','../energy.mjs','../stores.mjs','../materials.mjs','../record.mjs','../timing.mjs','../turned.mjs','../native/solver.mjs']
const hashes = () => Object.fromEntries(sources.filter(s=>existsSync(new URL(s,import.meta.url))).map(file=>[file,sha(file)]))
const report = {node:process.version, start:hashes(), groups:requested.length ? requested : groups, results:[]}
const json = obj => JSON.stringify(obj, (k,v)=> typeof v==='number' && !Number.isFinite(v) ? String(v) : v)
console.log(run)
let labs, traces, measurements
async function test(group, name, evaluate) {
  if (!report.groups.includes(group)) return
  labs = new Map()
  traces = []
  measurements = {}
  const entry = {group,name,measurements,pass:false}
  try {
    await evaluate()
    entry.pass = true
  } catch (error) {
    entry.error = error.stack
    entry.firstDifference = traces.map(({frames})=>frames.at(-1))
    console.error(name,error.message)
    process.exitCode = 1
  } finally {
    for (const lab of labs.keys()) lab.dispose()
    entry.trace = (entry.pass ? 'passed/' : 'failed/')+name+'.json.gz'
    mkdirSync(run+'/'+entry.trace.split('/')[0],{recursive:true})
    writeFileSync(run+'/'+entry.trace,gzipSync(json({entry,traces})))
    report.results.push(entry)
  }
}
const zero = [0,0,0], I = [0,0,0,1], Z = [0,0,1]
const scale = (v,k) => v.map(x=>x*k)
const sub = (a,b) => a.map((x,i)=>x-b[i])
const norm = a => Math.hypot(...a)
const axis = (i,k=1) => zero.map((_,j)=>i===j?k:0)
const quat = (i,angle) => [...axis(i,Math.sin(angle/2)),Math.cos(angle/2)]
const rot = (q,v) => new Vector3(...v).applyQuaternion(new Quaternion(...q)).toArray()
const xyz = ({x,y,z}) => [x,y,z]
const close = (x,y,tol,label) => assert.ok(Math.abs(x-y)<=tol,label+' measured '+x+', expected '+y+' ± '+tol)
const near = (a,b,tol,label) => close(norm(sub(a,b)),0,tol,label+' vector error')
const material = (density=1000,friction=0,restitution=0) => ({density,friction,restitution,color:'#8799bb'})
const size = [.2,.1,.05] // 1 kg at 1000 kg/m³.
const box = (id,p=zero,s=size) => ({id,p,material:'m',shape:{type:'box',size:s}})
const ball = (id,p,r=.025) => ({id,p,material:'m',shape:{type:'ball',radius:r}})
const wall = (id,p,s) => ({...box(id,p,s),fixed:true,source:'固定于试验室的承载边界'})
const link = (type,a,b,pa=zero,pb=zero) => ({type,id:a+'-'+b,a,b,pa,pb,source:'试验夹具的两个局部接点'})
const blueprint = (parts,opts={}) => ({id:'bench',name:'中性试验台',version:1,gravity:zero,materials:{m:material()},parts,...opts})
const part = (f,id) => f.parts.find(p=>p.id===id)
const loaded = (frame,a,b) => frame.contacts.some(c=>c.normalImpulse>0 &&
  (c.a===a && c.b===b || c.a===b && c.b===a))
const latest = lab => labs.get(lab).frames.at(-1)
function sample(lab) {
  const trace = labs.get(lab)
  const {tick,time,parts,contacts,links,changes,stores,energy} = lab.snapshot()
  const frame = {tick,time,parts,contacts,links,changes,stores,energy,read:trace.observe.map(id=>lab.inspect(id))}
  trace.frames.push(structuredClone(frame))
  assert.equal(tick,lab.tick)
  close(time,tick*lab.dt,1e-10,'clock')
  for (const p of parts) {
    assert.ok([...p.p,...p.q,...p.com,...p.v,...p.w,p.mass,p.kinetic].every(Number.isFinite),'invalid state '+p.id+' at '+tick)
    if (!lab.bodies.get(p.id).spec.fixed) assert.ok(p.mass>0 && lab.bodies.get(p.id).body.isDynamic(),'dynamic mass '+p.id)
  }
  return frame
}
async function open(design,observe=[],dt=1/240,save=null) {
  const trace = {design:structuredClone(design),dt,save:structuredClone(save),observe,events:[],frames:[]}
  traces.push(trace)
  const lab = save ? await restoreLab(save) : await createLab(structuredClone(design),{dt})
  labs.set(lab,trace)
  close(lab.dt,dt,1e-10,'dt')
  sample(lab)
  return lab
}
function command(lab,event) {
  labs.get(lab).events.push({afterTick:lab.tick,event:structuredClone(event)})
  lab.command(event)
}
const impulse = (lab,id,vector,point) => command(lab,{type:'impulse',id,vector,...(point ? {point} : {})})
function step(lab,n=1,check) {
  const start = lab.tick
  for (let k=1;k<=n;k++) {
    lab.step()
    const frame = sample(lab)
    assert.equal(frame.tick,start+k)
    check?.(frame,k)
  }
  return latest(lab)
}
const inertia = (s,m) => s.map((_,i)=>m*(s[(i+1)%3]**2+s[(i+2)%3]**2)/12)
const names = ['Tx','Ty','Tz','Rx','Ry','Rz']
for (const [n,label] of names.entries()) for (const sign of [-1,1]) {
  await test('motion','T1-'+label+(sign>0?'-pos':'-neg'),async()=>{
    const i = n%3, spin = n>=3, J = inertia(size,1)[i]
    const lab = await open(blueprint([box('a')]),['a'])
    const expected = axis(i,sign)
    command(lab,{type:spin?'torqueImpulse':'impulse',id:'a',vector:scale(expected,spin?J:1)})
    assert.equal(lab.tick,0)
    const final = step(lab,480,({time,parts:[p],read:[r]})=>{
      near(p.v,spin?zero:expected,2e-5,'linear velocity')
      near(p.w,spin?expected:zero,2e-5,'angular velocity')
      near(p.com,spin?zero:scale(expected,time),2e-4,'COM')
      near(p.q,spin?quat(i,sign*time):I,2e-4,'orientation')
      close(p.kinetic,.5*(spin?J:1),2e-6,'kinetic energy')
      assert.deepEqual(r.axes,Array(6).fill('自由'))
      assert.equal(r.contacts.length,0)
    })
    measurements.end = final.parts[0]
  })
}
for (const sign of [-1,1]) await test('motion','eccentric-'+(sign>0?'pos':'neg'),async()=>{
  const lab = await open(blueprint([box('a')]))
  impulse(lab,'a',[0,sign*.1,0],[.1,0,0])
  const J = inertia(size,1)[2], w = sign*.01/J
  const p = step(lab,60).parts[0]
  near(p.v,[0,.1*sign,0],1e-5,'eccentric translation')
  near(p.w,[0,0,w],1e-5,'lever arm')
  close(p.kinetic,.005+.5*J*w*w,2e-6,'translation + rotation')
  measurements.omega = p.w
})
await test('motion','gravity-half-step',async()=>{
  const errors = []
  for (const hz of [240,480]) {
    const lab = await open(blueprint([box('a')],{gravity:[0,-9.81,0]}),[],1/hz)
    const p = step(lab,hz/2).parts[0]
    near(p.v,[0,-4.905,0],2e-4,'gravity')
    errors.push(Math.abs(p.com[1]+9.81/8))
    close(errors.at(-1),0,9.81*.5/(2*hz)+1e-5,'fall displacement')
  }
  measurements.verticalErrors = errors
  assert.ok(errors[1]<errors[0])
})
await test('motion','equal-shape-density',async()=>{
  const lab = await open(blueprint([box('a'),{...box('b',[0,1,0]),material:'dense'}],
    {materials:{m:material(),dense:material(3000)}}))
  for (const [id,m] of [['a',1],['b',3]]) {
    const p = part(latest(lab),id)
    close(p.mass,m,1e-6,'density mass')
    near(xyz(lab.bodies.get(id).body.principalInertia()),inertia(size,m),2e-7,'inertia')
    impulse(lab,id,[.3,0,0])
  }
  const f = step(lab,120)
  measurements.speeds = f.parts.map(p=>p.v[0])
  near(measurements.speeds,[.3,.1],1e-5,'density response')
})
await test('motion','faceted-cylinder',async()=>{
  const radius=.12, depth=.05
  const lab=await open(blueprint([{id:'a',material:'m',shape:{type:'cylinder',radius,depth},p:zero}]))
  const angle=2*Math.PI/224
  const m=1000*112*radius**2*Math.sin(angle)*depth
  const J=m*radius**2*(2+Math.cos(angle))/6
  close(latest(lab).parts[0].mass,m,1e-5,'mass of the actual polygonal prism')
  command(lab,{type:'torqueImpulse',id:'a',vector:[0,0,J]})
  const p=step(lab,120).parts[0]
  measurements.expected={m,J}
  measurements.actual={mass:p.mass,velocity:p.w,energy:p.kinetic}
  near(p.w,[0,0,1],1e-4,'axial moment of the actual prism')
  close(p.kinetic,.5*J,1e-6,'inertial energy')
})

// The rectangular aperture and the inertia calculation use independent formulas.
const rect = (x,w,h) => [[x-w,-h],[x+w,-h],[x+w,h],[x-w,h]]
const plate = x => ({id:'panel',p:zero,material:'m',shape:{type:'plate',depth:.04,
  outline:rect(0,.4,.25),holes:[rect(x,.1,.1)]}})
for (const h of [0,.17]) await test('contact','plate-mass-'+h,async()=>{
  const lab = await open(blueprint([plate(h)]))
  const m = 16-1.6, c = -1.6*h/m
  const p = latest(lab).parts[0]
  const target = sub(inertia([.8,.5,.04],16),inertia([.2,.2,.04],1.6))
    .map((v,i)=>i ? v-1.6*h*h-m*c*c : v)
  const sort = a => a.toSorted((a,b)=>a-b)
  measurements.inertia = xyz(lab.bodies.get('panel').body.principalInertia())
  close(p.mass,m,2e-5,'area without hole')
  near(p.com,[c,0,0],1e-6,'hole-adjusted COM')
  near(sort(measurements.inertia),sort(target),3e-6,'hole-adjusted inertia')
})
for (const [name,h,x,angle,hit] of [
  ['center',0,0,0,false],['rim',0,.09,0,true],['solid',.17,0,0,true],
  ['moved',.17,.17,0,false],['flipped',.17,.17,Math.PI,false],['flipped-edge',.17,.26,Math.PI,true],
  ['turned',0,0,Math.PI/2,false],['turned-edge',0,-.09,Math.PI/2,true]
]) await test('contact','hole-'+name,async()=>{
  const q = quat(1,angle), world = v=>rot(q,v), local = v=>rot(quat(1,-angle),v)
  const panel = {...plate(h),q,fixed:true,source:'固定在边框上的试验板'}
  const probe = {...ball('probe',world([x,0,.25])),mass:1}
  const lab = await open(blueprint([panel,probe]),['probe'])
  let first = null, maxDepth = 0
  impulse(lab,'probe',world([0,0,-1]))
  const f = step(lab,120,({tick,read:[r]})=>{
    maxDepth = Math.max(maxDepth,r.penetration)
    if (r.normalImpulse>0 && !first) first = {tick,localCOM:local(r.com),contacts:r.contacts}
  })
  const p = part(f,'probe')
  Object.assign(measurements,{first,maxDepth,final:local(p.com),v:local(p.v)})
  assert.equal(!!first,hit,'first normal load')
  if (hit) {
    assert.ok(first.localCOM[2]>.02 && first.localCOM[2]<.05,'load on the entrance surface')
    assert.ok(local(p.v)[2]>-.95,'probe lost inward speed')
    const point = first.contacts.find(c=>c.normalImpulse>0).point
    const edgeX = name==='solid' ? x : h+.1*Math.sign(x-h)
    near(local(point),[edgeX,0,.02],1e-5,'first panel contact')
  } else {
    near(local(p.com),[x,0,-.25],2e-5,'unimpeded path')
    near(local(p.v),[0,0,-1],2e-5,'no load')
  }
})
for (const e of [0,.8]) for (const hz of [240,480]) for (let phase=0;phase<8;phase++) {
  const suffix = hz===240 && !phase ? '' : '-'+hz+'-'+phase
  await test('contact','two-balls-e'+e+suffix,async()=>{
    const parts = [-1,1].map((s,i)=>({...ball('ab'[i],[(.15+phase/(16*hz))*s,0,0],.05),mass:1}))
    const lab = await open(blueprint(parts,{materials:{m:material(1000,0,e)}}),['a','b'],1/hz)
    measurements.idealImpactTick=hz*.2+phase/8
    impulse(lab,'a',[1,0,0])
    const f = step(lab,hz/2,({tick,parts:[a,b],read:[r]})=>{
      near(a.v.map((x,i)=>a.mass*x+b.mass*b.v[i]),[1,0,0],1e-5,'collision momentum')
      if (r.normalImpulse>0) measurements.firstLoad ??= tick
    })
    const [a,b]=f.parts
    measurements.speeds=[a.v[0],b.v[0]]
    assert.ok(measurements.firstLoad)
    near(measurements.speeds,[(1-e)/2,(1+e)/2],1e-3,'normal restitution')
  })
}
for (const hz of [240,480]) await test('contact',hz===240?'rough-plane':'rough-plane-half-step',async()=>{
  const speeds=[], heights=[]
  measurements.runs=[]
  for (const mu of [0,.4]) {
    const lab=await open(blueprint([wall('floor',[0,-.05,0],[4,.1,2]),box('shoe',[0,.05,0])],
      {gravity:[0,-9.81,0],materials:{m:material(1000,mu)}}),['shoe'],1/hz)
    const record={mu,firstOutside:null,maxPenetration:0}
    measurements.runs.push(record)
    impulse(lab,'shoe',[1,0,0])
    const p=part(step(lab,hz/2,({tick,read:[r]})=>{
      if (Math.abs(r.com[1]-.05)>.001) record.firstOutside ??= tick
      record.maxPenetration=Math.max(record.maxPenetration,r.penetration)
    }),'shoe')
    speeds.push(p.v[0])
    heights.push(p.com[1])
  }
  Object.assign(measurements,{speeds,heights})
  near(speeds,[1,0],1e-3,'material friction')
  for (const h of heights) close(h,.05,.001,'plane support')
  for (const record of measurements.runs) assert.equal(record.firstOutside,null,'support excursion')
})
await test('contact','thin-wall',async()=>{
  const lab = await open(blueprint([wall('sheet',zero,[.002,1,1]),{...ball('probe',[-.02,0,0],.005),mass:1}]),['probe'])
  impulse(lab,'probe',[12,0,0])
  const f = step(lab,12,({read:[r],tick})=>{
    if (r.normalImpulse>0) measurements.firstLoad ??= tick
    assert.ok(r.com[0]<0,'tunnelled through thin sheet')
  })
  measurements.final = f.read[0]
  assert.ok(measurements.firstLoad)
  assert.ok(f.read[0].v[0]<=1e-4)
})
for (const angle of [-.25,.25]) await test('contact','incline-'+angle,async()=>{
  const q=quat(2,angle), normal=rot(q,[0,1,0])
  const deck={...wall('slope',scale(normal,-.05),[4,.1,1]),q}
  const lab=await open(blueprint([deck,ball('bead',scale(normal,.05),.05)],
    {gravity:[0,-9.81,0]}),['bead'])
  const f=step(lab,120)
  assert.ok(loaded(f,'bead','slope'))
  const p=part(f,'bead')
  measurements.localCOM=rot(quat(2,-angle),p.com)
  measurements.localV=rot(quat(2,-angle),p.v)
  close(measurements.localCOM[1],.05,.001,'incline normal support')
  close(measurements.localV[0],-9.81*Math.sin(angle)*.5,1e-4,'gravity along frictionless incline')
})

// A fixed pedestal holds the mobile block's centre at its bearing. The long arm is
// the ideal joint support, not a wall intersecting the block or limiting its travel.
const allowed = {fixed:[],hinge:[5],slider:[2],cylinder:[2,5],ball:[3,4,5],spring:[0,1,2,3,4,5]}
function fixture(type,q=I) {
  const arm = {...wall('frame',[-.6,0,0],[.1,.1,.1]),q}
  const joint = link(type,'frame','a',type==='spring'?zero:[.6,0,0])
  if (['hinge','slider','cylinder'].includes(type)) joint.axis=Z
  if (type==='spring') Object.assign(joint,{rest:.6,stiffness:10,damping:.5})
  return blueprint([arm,{...box('a'),q}],{links:[joint]})
}
for (const [type,free] of Object.entries(allowed)) {
  for (const [n,label] of names.entries()) for (const sign of [-1,1]) {
    await test('joints',type+'-'+label+(sign>0?'-pos':'-neg'),async()=>{
      const lab = await open(fixture(type),['a'])
      const spin = n>=3, i=n%3, mobile=free.includes(n)
      const unit = spin ? inertia(size,1)[i] : 1
      const load = axis(i,unit*sign)
      command(lab,{type:spin?'torqueImpulse':'impulse',id:'a',vector:load})
      const first = step(lab)
      const r = first.read[0]
      const velocity = p => spin ? p.w : p.v
      const response = velocity(r)[i]
      // On a principal axis through the COM the impulse balance is scalar.
      const reaction = unit*response-load[i]
      Object.assign(measurements,{mobile,response,reaction,reported:r.reaction,axes:r.axes})
      assert.ok(lab.linked('frame-a') && r.links.includes('frame-a'))
      assert.equal(r.contacts.length,0)
      assert.equal(r.axes[n],mobile?'自由':'约束')
      if (type==='spring') {
        assert.ok(response*sign>.95,'no spring axis lock')
        return
      }
      const target = mobile?sign:0
      close(response,target,1e-4,'joint first velocity')
      close(reaction,mobile?0:-load[i],unit*1e-4,'inferred constraint impulse')
      if (!spin) near(r.reaction,mobile?zero:scale(load,-1),1e-4,'joint impulse')
      const p = part(step(lab,59),'a')
      near(p.com,spin?zero:axis(i,.25*target),1e-4,'relative translation')
      near(p.q,spin?quat(i,.25*target):I,1e-4,'relative rotation')
      near(velocity(p),axis(i,target),1e-4,'joint sustained velocity')
    })
  }
}
await test('joints','rotated-cylinder',async()=>{
  const lab = await open(fixture('cylinder',quat(0,Math.PI/2)),['a'])
  impulse(lab,'a',[0,-1,1])
  command(lab,{type:'torqueImpulse',id:'a',vector:[0,-inertia(size,1)[2],0]})
  const p = part(step(lab,60),'a')
  near(p.com,[0,-.25,0],1e-4,'local axis translation')
  near(p.w,[0,-1,0],1e-4,'local axis spin')
})
for (const type of ['slider','cylinder','hinge']) await test('joints','inclined-'+type,async()=>{
  const design=fixture(type)
  const direction=[Math.SQRT1_2,Math.SQRT1_2,0]
  design.links[0].axis=direction
  const lab=await open(design,['a'])
  const rotational=type!=='slider'
  if (type!=='hinge') impulse(lab,'a',direction)
  if (rotational) command(lab,{type:'torqueImpulse',id:'a',vector:scale(direction,.001)})
  const f=step(lab)
  const r=f.read[0]
  Object.assign(measurements,{axes:r.axes,v:r.v,w:r.w,sources:r.sources})
  if (type!=='hinge') near(r.v,direction,1e-4,'oblique joint velocity')
  if (rotational) assert.ok(r.w[0]>.1 && r.w[1]>.1,'oblique joint rotates')
  const axes=r.axes.slice(rotational?3:0,rotational?6:3)
  assert.ok(axes[0]!=='约束' && axes[1]!=='约束' && axes[2]==='约束','retain a visible coupled axis')
  const coupled=['联动','联动','约束'], fixed=['约束','约束','约束']
  const expected=[...(type==='hinge'?fixed:coupled),...(type==='slider'?fixed:coupled)]
  assert.deepEqual(r.axes,expected)
  assert.deepEqual(r.sources[0].axes,expected)
  assert.equal(r.sources[0].dof,type==='cylinder'?2:1)
})
await test('joints','preload-release',async()=>{
  const design = fixture('spring')
  design.links[0].rest=.4
  const lab = await open(design,['a'])
  const first = step(lab).read[0]
  assert.ok(first.reaction[0]<0 && first.v[0]<0,'preload pulls toward the support')
  const before = step(lab,23).read[0]
  command(lab,{type:'detach',id:'frame-a'})
  step(lab,120,({read:[r]})=>{
    near(r.v,before.v,1e-5,'no pull after release')
    near(r.reaction,zero,1e-6,'no stale spring impulse')
    assert.equal(r.links.length,0)
  })
})

const change = (lab,type,id) => command(lab,{type,id})
const saved = lab => JSON.parse(JSON.stringify(lab.save()))
await test('assembly','T5-five-parts',async()=>{
  // A supports C and E. A-B is clamped, B-D hinged off centre so D bears on E.
  const cube = [.1,.1,.1]
  const design = blueprint([wall('A',[0,-.05,0],[2,.1,.6]),box('B',[0,.32,0],cube),
    box('C',[-.3,.05,0],cube),box('D',[.3,.15,0],cube),box('E',[.3,.05,0],cube)],
    {gravity:[0,-9.81,0],links:[
      link('fixed','A','B',[0,.37,0]),
      {...link('hinge','B','D',[.25,-.17,0],[-.05,0,0]),axis:Z},
      {...link('spring','C','E'),rest:.6,stiffness:15,damping:1}
    ]})
  const lab = await open(design,['B','C','D','E'])
  const initial = step(lab,60)
  assert.ok(loaded(initial,'A','C') && loaded(initial,'D','E'),'initial support and pressure')
  const idMap = new Map(lab.bodies)
  change(lab,'detach','A-B')
  assert.ok(lab.linked('A-B'),'changes wait for the step boundary')
  const freed = step(lab)
  assert.deepEqual(freed.read[0].links,['B-D'])
  assert.ok(lab.linked('B-D') && lab.linked('C-E') && loaded(freed,'A','C'))
  change(lab,'detach','B-D')
  impulse(lab,'B',[-1.5,1,0])
  const clear = step(lab)
  near(clear.read[0].reaction,zero,1e-6,'released B reaction')
  assert.deepEqual(clear.read[0].links,[])
  assert.deepEqual(clear.read[2].links,[])
  assert.deepEqual(clear.read[1].links,['C-E'])
  assert.deepEqual(clear.read[3].links,['C-E'])
  let landed = false
  const end = step(lab,100,f=>{
    if (loaded(f,'A','B')) landed = true
    if (!f.read[0].normalImpulse) near(f.read[0].reaction,zero,1e-6,'no ghost constraint')
  })
  Object.assign(measurements,{first:freed.tick,second:clear.tick,landed})
  assert.ok(landed && loaded(end,'D','E') && loaded(end,'A','C'),'real support survives both releases')
  assert.ok(lab.linked('C-E'))
  assert.equal(end.parts.length,5)
  for (const [id,entry] of idMap) {
    assert.equal(lab.bodies.get(id).body,entry.body)
    assert.equal(part(end,id).mass,part(initial,id).mass)
  }
})
await test('assembly','T5-return-panel',async()=>{
  const clamp = link('fixed','frame','panel',[.6,0,0])
  const design = blueprint([wall('frame',[-.6,0,0],[.1,.1,.1]),plate(0),
    {...ball('left',[-.25,0,.2]),mass:1},{...ball('right',[.25,0,.2]),mass:1}],{links:[clamp]})
  const lab = await open(design,['panel'])
  const identity = l => [...l.bodies].map(([id,e])=>[id,e.body.mass(),e.colliders.length])
  const instances = identity(lab)
  const mass = part(latest(lab),'panel').mass
  impulse(lab,'panel',[1,0,0])
  const seated = step(lab)
  near(seated.read[0].reaction,[-1,0,0],1e-5,'original clamp load')
  change(lab,'detach',clamp.id)
  impulse(lab,'panel',[mass,0,0])
  const outward = step(lab,144,({read:[r]})=>{
    assert.deepEqual(r.links,[])
    near(r.reaction,zero,1e-6,'detached clamp')
    near(r.v,[1,0,0],1e-5,'continuous release')
  })
  near(outward.read[0].com,[.6,0,0],1e-4,'removed panel')
  assert.deepEqual(identity(lab),instances)
  const free = await open(design,['panel'],lab.dt,saved(lab))
  assert.deepEqual(latest(free),outward)
  for (const l of [lab,free]) {
    change(l,'attach',clamp.id) // Far away: no clamping force, no snap.
    impulse(l,'panel',[-2*mass,0,0])
    impulse(l,'left',[0,0,-1])
    const arrival = step(l,144,({read:[r]})=>{
      assert.ok(!l.linked(clamp.id))
      near(r.v,[-1,0,0],1e-5,'free return')
      near(r.reaction,zero,1e-6,'unseated clamp')
    })
    near(part(arrival,'left').com,[-.25,0,-.4],1e-4,'absent panel does not block the old site')
    near(arrival.read[0].com,zero,1e-4,'return under applied impulse')
    change(l,'attach',clamp.id)
    const seatedAgain = step(l)
    assert.ok(l.linked(clamp.id))
    near(seatedAgain.read[0].reaction,[mass,0,0],1e-3,'clamp impulse from incoming panel')
    impulse(l,'right',[0,0,-1])
    let blocked = false
    const last = step(l,100,f=>{if (loaded(f,'panel','right')) blocked = true})
    assert.ok(blocked && part(last,'right').com[2]>.02)
    assert.deepEqual(identity(l),instances)
  }
  assert.deepEqual(latest(lab),latest(free))
  const restored = await open(design,['panel'],lab.dt,saved(lab))
  assert.ok(restored.linked(clamp.id))
  assert.deepEqual(identity(restored),instances)
  assert.deepEqual(step(lab),step(restored))
  measurements.reloadedTick = restored.tick
})

await test('assembly','T5-free-pair',async()=>{
  const design=blueprint([box('a',[-.15,0,0]),box('b',[.15,0,0])],
    {links:[link('fixed','a','b',[.15,0,0],[-.15,0,0])]})
  const lab=await open(design,['a','b'])
  impulse(lab,'a',[0,.2,0])
  const before=step(lab,48)
  assert.ok(before.parts.every(p=>p.w[2]<-.1),'fixed pair together can rotate')
  const totals=f=>f.parts.reduce(([m,x,y,h],p)=>[
    m+p.mass,x+p.mass*p.v[0],y+p.mass*p.v[1],
    h+p.mass*(p.com[0]*p.v[1]-p.com[1]*p.v[0])+inertia(size,p.mass)[2]*p.w[2]
  ],[0,0,0,0])
  measurements.before=totals(before)
  change(lab,'detach','a-b')
  const after=step(lab)
  measurements.after=totals(after)
  near(measurements.after,measurements.before,1e-6,'release mass, momentum and angular momentum')
  for (const p of after.read) {
    near(p.v,part(before,p.id).v,1e-6,'point velocity on release')
    near(p.w,part(before,p.id).w,1e-6,'spin on release')
    near(p.reaction,zero,1e-6,'old force gone')
  }
})
for (const type of ['fixed','hinge','slider','cylinder','ball']) {
  await test('assembly','seat-'+type,async()=>{
    const lab=await open(fixture(type),['a'])
    change(lab,'detach','frame-a')
    if (type==='slider') impulse(lab,'a',[0,0,.3])
    else command(lab,{type:'torqueImpulse',id:'a',vector:[0,0,inertia(size,1)[2]]})
    const loose=step(lab,60).read[0]
    assert.ok(!lab.linked('frame-a'))
    change(lab,'attach','frame-a')
    const next=step(lab).read[0]
    assert.equal(lab.linked('frame-a'),type!=='fixed','only permitted relative motion can engage')
    near(next.v,loose.v,1e-5,'linear continuity')
    near(next.w,loose.w,1e-5,'angular continuity')
    if (type==='slider') assert.ok(next.com[2]>.075)
    else near(next.q,quat(2,61*lab.dt),1e-5,'no angular snap')
  })
}

const grab = (lab,point,target,key='pointer')=>command(lab,{type:'grab',key,id:'a',point,target})
const move = (lab,target,key='pointer')=>command(lab,{type:'move',key,target})
const release = (lab,key='pointer')=>command(lab,{type:'letGo',key})
const control = (lab,id,on)=>command(lab,{type:'control',id,on})
for (const sign of [-1,0,1]) for (const arm of [0,.05]) {
  await test('hands','grab-'+sign+'-'+arm,async()=>{
    const lab=await open(blueprint([box('a')]),['a'])
    const point=[0,arm,0]
    grab(lab,point,point)
    near(step(lab).parts[0].v,zero,1e-7,'stationary grip')
    move(lab,[.2*sign,arm,0])
    const first=step(lab).parts[0]
    measurements.first=first
    if (sign) {
      assert.ok(sign*first.v[0]>0 && sign*first.com[0]<.2,'finite hand response')
      if (arm) assert.ok(sign*first.w[2]<0,'grip torque follows arm')
    } else near(first.v,zero,1e-7,'no hand drift')
    close(first.w[2]*inertia(size,1)[2],-arm*first.mass*first.v[0],1e-6,'force applied at grip')
    release(lab)
    step(lab,60,({parts:[p]})=>{
      near(p.v,first.v,1e-5,'no residual hand force')
      near(p.w,first.w,1e-5,'spin retained')
    })
  })
}
await test('hands','grip-gravity',async()=>{
  const lab=await open(blueprint([box('a')],{gravity:[0,-9.81,0]}),['a'])
  grab(lab,[.1,0,0],[.1,0,0])
  const first=step(lab).parts[0]
  near(first.v,[0,-9.81*lab.dt,0],1e-6,'no undeclared weight support')
  near(first.w,zero,1e-6,'no invented first torque')
  const held=step(lab,12).parts[0]
  assert.ok(held.w[2]>0,'later tension has a lever arm')
  release(lab)
  const free=step(lab).parts[0]
  near(sub(free.v,held.v),[0,-9.81*lab.dt,0],1e-6,'gravity only')
})
await test('hands','continuous-control',async()=>{
  const lab=await open(blueprint([box('a')],{controls:[
    {id:'push',type:'force',body:'a',vector:[2,0,0]},
    {id:'turn',type:'torque',body:'a',vector:[0,0,inertia(size,1)[2]]}
  ]}),['a'])
  control(lab,'push',true)
  control(lab,'turn',true)
  const both=step(lab,60).parts[0]
  near(both.v,[.5,0,0],1e-5,'force integrated once per step')
  near(both.w,[0,0,.25],1e-5,'torque integrated once per step')
  control(lab,'turn',false)
  const push=step(lab,60).parts[0]
  near(push.v,[1,0,0],1e-5,'other input unaffected')
  near(push.w,both.w,1e-5,'turn released')
  control(lab,'push',false)
  near(step(lab,60).parts[0].v,push.v,1e-5,'push released')
})
await test('hands','drag-blocked',async()=>{
  const lab=await open(blueprint([box('a'),wall('stop',[.18,0,0],[.04,1,1]),box('b',[0,1,0])],
    {controls:[{id:'press',type:'force',body:'b',vector:[0,2,0]}]}),['a','b'])
  grab(lab,[0,0,.025],[0,0,.025])
  control(lab,'press',true)
  move(lab,[.45,0,.025])
  step(lab,60,f=>{
    const a = part(f,'a')
    assert.ok(a.com[0]<.16,'stop is still solid')
    if (loaded(f,'a','stop')) measurements.firstStop ??= f.tick
  })
  assert.ok(measurements.firstStop && part(latest(lab),'a').com[0]>0)
  near(part(latest(lab),'b').v,[0,.5,0],1e-5,'independent press')
  control(lab,'press',false)
  release(lab)
  near(part(step(lab,40),'b').v,[0,.5,0],1e-5,'no residual press')
})

await test('hands','independent-sources',async()=>{
  const lab=await open(blueprint([box('a')],{controls:[{id:'press',type:'force',body:'a',vector:[2,0,0]}]}),['a'])
  const key=(key,on)=>command(lab,{type:'control',id:'press',key,on})
  key('pointer',true)
  key('space',true)
  key('space',true)
  near(step(lab,30).parts[0].v,[.25,0,0],1e-5,'one actuator with repeated input')
  key('pointer',false)
  near(step(lab,30).parts[0].v,[.5,0,0],1e-5,'space still held')
  key('space',false)
  near(step(lab,30).parts[0].v,[.5,0,0],1e-5,'all sources released')
})
await test('hands','symmetric-couple',async()=>{
  const first=[]
  for (const order of [[1,-1],[-1,1]]) {
    const lab=await open(blueprint([box('a')]),['a'])
    for (const s of order) grab(lab,[0,.05*s,0],[.08*s,.05*s,0],String(s))
    first.push(step(lab).parts[0])
  }
  measurements.both=first
  for (const p of first) {
    assert.ok(p.w[2]<0,'the applied couple turns the body')
    near(p.v,zero,1e-6,'paired grips cancel linear impulses')
  }
})

function hingePair() {
  return blueprint([wall('frame',[-.6,0,0],[.1,.1,.1]),box('a'),box('b',[.3,0,0])],
    {links:[link('fixed','frame','a',[.6,0,0]),
      {...link('hinge','a','b',[.15,0,0],[-.15,0,0]),axis:Z}]})
}
function anchors(lab) {
  const points=[]
  const world=(body,p)=>new Vector3(...xyz(p)).applyQuaternion(new Quaternion().copy(body.rotation()))
    .add(body.translation()).toArray()
  lab.world.impulseJoints.forEach(j=>{
    points.push(world(j.body1(),j.anchor1()),world(j.body2(),j.anchor2()))
  })
  assert.equal(points.length,2,'only the real hinge remains')
  return points
}
await test('replay','T5-rotated-hinge',async()=>{
  const design=hingePair()
  const lab=await open(design,['a','b'])
  change(lab,'detach','frame-a')
  impulse(lab,'b',[.5,.4,0])
  const start=step(lab,96)
  measurements.anchors=anchors(lab)
  const [p,q]=measurements.anchors
  near(p,q,1e-4,'detached hinge coincident anchors')
  assert.ok(norm(sub(p,[.15,0,0]))>.05,'physical transport of hinge')
  assert.ok(Math.abs(part(start,'a').q[2])>.05,'hinge rotated before save')
  const restored=await open(design,['a','b'],lab.dt,saved(lab))
  assert.equal(restored.linked('frame-a'),false)
  assert.ok(restored.linked('a-b'))
  assert.deepEqual(anchors(restored),measurements.anchors)
  assert.deepEqual(latest(restored),start)
  for (let i=1;i<=120;i++) {
    const continued=step(lab)
    assert.deepEqual(step(restored),continued,'rotation/reaction mismatch at '+lab.tick)
    assert.deepEqual(anchors(restored),anchors(lab))
    if (i===1) measurements.firstRead=continued.read
  }
})
await test('replay','T5-turn-release-reconnect',async()=>{
  const design=hingePair()
  const lab=await open(design,['a','b'])
  change(lab,'detach','frame-a')
  impulse(lab,'b',[.35,.2,0],[.08,0,0])
  const first=step(lab,60)
  assert.ok(norm(sub(part(first,'a').q,part(first,'b').q))>.03,'real relative hinge rotation')
  change(lab,'detach','a-b')
  const free=step(lab)
  for (const p of free.read) near(p.reaction,zero,1e-6,'both old connections gone')
  const branch=await open(design,['a','b'],lab.dt,saved(lab))
  assert.deepEqual(latest(branch),free)
  for (const l of [lab,branch]) {
    change(l,'attach','a-b')
    const next=step(l)
    assert.ok(l.linked('a-b') && !l.linked('frame-a'))
    const [a,b]=anchors(l)
    near(a,b,1e-4,'correct anchor on reattachment')
    assert.ok(norm(sub(a,[.15,0,0]))>.03,'hinge was not snapped to world origin')
    assert.ok(norm(sub(part(next,'a').q,part(next,'b').q))>.03,'relative turn retained')
  }
  assert.deepEqual(latest(branch),latest(lab))
  for (let t=0;t<60;t++) assert.deepEqual(step(branch),step(lab))
})
await test('replay','reimport-metric',async()=>{
  const design=blueprint([{...plate(.17),q:quat(1,.5)}])
  let lab=await open(design,['panel'])
  impulse(lab,'panel',[.5,.1,.4],[.02,.2,.02])
  const base=step(lab,12)
  const mesh=lab.bodies.get('panel').geometry.getAttribute('position').array
  for (let i=0;i<4;i++) {
    lab=await open(design,['panel'],lab.dt,saved(lab))
    assert.deepEqual(latest(lab),base,'metric reload '+i)
    assert.deepEqual(lab.bodies.get('panel').geometry.getAttribute('position').array,mesh)
  }
})
await test('replay','T7-pending-commands',async()=>{
  const design=blueprint([box('a')],{controls:[{id:'button',type:'force',body:'a',vector:[.3,0,0]}]})
  const lab=await open(design,['a'])
  grab(lab,[.1,0,0],[.1,.025,0])
  control(lab,'button',true)
  step(lab,12)
  move(lab,[.15,.02,0])
  const record=saved(lab), frozen=json(record)
  const branch=await open(design,['a'],lab.dt,record)
  for (let i=0;i<60;i++) {
    for (const l of [lab,branch]) {
      if (i===5) release(l)
      if (i===20) control(l,'button',false)
    }
    assert.deepEqual(step(branch),step(lab),'pending command replay '+i)
  }
  const held=lab.snapshot()
  impulse(branch,'a',[0,0,.2])
  step(branch)
  assert.deepEqual(lab.snapshot(),held,'branch changed original world')
  assert.equal(json(record),frozen,'branch overwrote save')
})
await test('replay','T7-T8-observe-cadence-and-skin',async()=>{
  const design=hingePair()
  design.gravity=[0,-4,0]
  design.parts.push(wall('floor',[0,-.55,0],[4,.1,2]))
  const skin=structuredClone(design)
  skin.id='other-asset'
  skin.name='独立资产'
  skin.materials.m.color='#9c5ede'
  for (const p of skin.parts) { p.name='部件 '+p.id; p.color='#d35422' }
  const actions = new Map([
    [0,{type:'grab',id:'b',key:'p',point:[.1,0,0],target:[.4,0,0]}],
    [8,{type:'move',key:'p',target:[.36,.1,0]}],
    [32,{type:'move',key:'p',target:[.3,-.1,0]}],
    [48,{type:'letGo',key:'p'}],
    [64,{type:'detach',id:'a-b'}],
    [72,{type:'impulse',id:'b',vector:[.1,.1,0]}]
  ])
  const baseline=[]
  measurements.matches={}
  for (const mode of ['off','on','toggle','reskin',30,60,120]) {
    const lab=await open(mode==='reskin'?skin:design)
    const stride=typeof mode==='number'?240/mode:1
    for (let t=0;t<240;t+=stride) {
      if (actions.has(t)) command(lab,actions.get(t))
      if (mode==='on' || mode==='toggle' && t%2) {
        const before=lab.snapshot()
        for (const {id} of design.parts) lab.inspect(id)
        assert.deepEqual(lab.snapshot(),before,'inspection wrote state at '+t)
      }
      lab.step(stride)
      const frame=sample(lab)
      if (mode==='off') baseline.push(frame)
      else assert.deepEqual(frame,baseline[lab.tick-1],mode+' diverged at '+lab.tick)
    }
    measurements.matches[mode]=labs.get(lab).frames.length-1
  }
  measurements.firstImpact=baseline.find(f=>loaded(f,'b','floor'))?.tick
  assert.ok(measurements.firstImpact,'real contact in replay')
})

// Finite work between two independent bodies. The activation never supplies a
// velocity. The tests below derive energy and momenta again from raw SI states.
function pair({energy=1,right=1,offset=0,bearing}={}) {
  const store={id:'unit',a:'left',b:'right',pa:[.1,offset,0],pb:[-.1,offset,0],
    energy,source:'试验块相对两面的有限储能元件'}
  const design=blueprint([box('left',[-.3,0,0]),{...box('right',[.3,0,0]),mass:right}],{stores:[store]})
  if (bearing) {
    const joint=link(bearing,'left','right',[.3,0,0],[-.3,0,0])
    if (bearing==='slider') joint.axis=[1,0,0]
    design.links=[joint]
    store.link=joint.id
  }
  return design
}
const trigger = lab=>command(lab,{type:'activate',id:'unit'})
function budget(f) {
  const momenta=f.parts.map(p=>scale(p.v,p.mass))
  const P=momenta[0].map((x,i)=>x+momenta[1][i])
  const sumP=norm(momenta[0])+norm(momenta[1])
  let h=0
  const energies=f.parts.map((p,i)=>{
    const J=inertia(size,p.mass)[2]
    near(p.w.slice(0,2),[0,0],1e-5,'planar excitation')
    h+=p.com[0]*momenta[i][1]-p.com[1]*momenta[i][0]+J*p.w[2]
    const k=.5*(p.mass*norm(p.v)**2+J*p.w[2]**2)
    close(p.kinetic,k,1e-5,'independent kinetic energy')
    return k
  })
  return {P,sumP,h,energies,K:energies[0]+energies[1]}
}
function checkStore(f,capacity) {
  const [s]=f.stores
  assert.equal(s.id,'unit')
  assert.ok(s.spent>=0 && s.remaining>=0,'no overdraft at '+f.tick)
  close(s.remaining+s.spent,capacity,1e-9,'energy allocation')
  close(f.energy.remaining,s.remaining,1e-9,'store and ledger')
  assert.ok(['ready','active','spent','interrupted'].includes(s.status))
  assert.ok(s.releases===0 || s.releases===1,'single use')
  return s
}
function boundary(f) {
  const s=f.stores[0]
  const timeline=measurements.boundaries ??= []
  if (timeline.at(-1)?.status!==s.status || f.changes.length) {
    timeline.push({tick:f.tick,status:s.status,releases:s.releases,spent:s.spent,changes:f.changes})
  }
}
for (const hz of [240,480]) for (const [name,energy,right,leftV,rightV] of [
  ['equal',1,1,-1,1],['unequal',1.5,3,-1.5,.5],['low',.0025,1,-.05,.05]
]) await test('energy','T2-T3-T6-'+name+'-'+hz,async()=>{
  const lab=await open(pair({right,energy}),['left','right'],1/hz)
  const initial=budget(latest(lab))
  boundary(latest(lab))
  trigger(lab)
  let lastSpent=0, peak=0
  const finish=step(lab,2*hz,f=>{
    const s=checkStore(f,energy)
    boundary(f)
    assert.ok(s.spent>=lastSpent,'uncommanded regeneration')
    if (s.spent>lastSpent) {
      measurements.firstLoad ??= f.tick
      measurements.lastLoad=f.tick
    }
    lastSpent=s.spent
    const {K}=budget(f)
    close(K+f.energy.remaining,energy,.01*energy,'independent balance')
    close(f.energy.kinetic,K,1e-5,'reported kinetic energy')
    close(f.energy.residual,0,.01*energy,'energy residual')
    close(f.energy.work,0,1e-9,'no external work')
    assert.equal(f.contacts.length,0)
    peak=Math.max(peak,...f.read.map(r=>r.penetration))
    if (f.tick===hz) measurements.afterOneSecond={K,store:s}
  })
  const end=budget(finish), actual=finish.parts.map(p=>p.v[0])
  Object.assign(measurements,{expected:[leftV,rightV],actual,end,peak})
  assert.ok(measurements.firstLoad && measurements.lastLoad<=hz,'one second after release')
  assert.equal(finish.stores[0].releases,1)
  assert.equal(finish.stores[0].status,'spent')
  close(end.K-initial.K,energy,.01*energy,'net mechanical work')
  near(end.P,initial.P,.001*end.sumP,'T3 momentum')
  for (const [i,speed] of [leftV,rightV].entries()) {
    near(finish.parts[i].v,[speed,0,0],.01*Math.abs(speed),'T2 speed')
    const target=.5*(i?right:1)*speed**2
    close(end.energies[i],target,.01*target,'individual kinetic energy')
  }
})
for (const hz of [240,480]) await test('energy','T4-zero-'+hz,async()=>{
  const design=pair({energy:0})
  const lab=await open(design,['left','right'],1/hz)
  const initial=latest(lab)
  boundary(initial)
  trigger(lab)
  trigger(lab)
  const quiet=f=>{
    const s=checkStore(f,0)
    boundary(f)
    assert.equal(s.releases,0)
    assert.equal(s.spent,0)
    for (const p of f.parts) {
      const noise=Math.max(norm(p.v),norm(p.w),norm(sub(p.com,part(initial,p.id).com)))
      measurements.maxNoise=Math.max(measurements.maxNoise??0,noise)
      close(noise,0,1e-9,'T4 zero input')
    }
  }
  step(lab,hz,quiet)
  const branch=await open(design,['left','right'],lab.dt,saved(lab))
  assert.deepEqual(latest(branch),latest(lab))
  trigger(branch)
  for (let i=0;i<hz;i++) {
    const f=step(branch,1,quiet), original=step(lab)
    assert.deepEqual(f.stores,original.stores)
    assert.deepEqual(f.parts,original.parts)
  }
})
for (const scenario of ['inactive','disconnected','restrained']) {
  await test('energy',scenario,async()=>{
    const bearing={disconnected:'slider',restrained:'fixed'}[scenario]
    const lab=await open(pair({bearing}),['left','right'])
    if (scenario==='disconnected') {
      change(lab,'detach','left-right')
      step(lab)
      assert.ok(!lab.linked('left-right'))
    }
    boundary(latest(lab))
    if (scenario!=='inactive') trigger(lab)
    step(lab,480,f=>{
      boundary(f)
      const s=checkStore(f,1)
      if (scenario==='inactive') assert.equal(s.releases,0)
      close(budget(f).K,0,1e-7,'no unsupported mechanical work')
      close(s.remaining,1,1e-7,'no disappearing balance')
      assert.ok(f.read.every(r=>r.reaction?.every(Number.isFinite)),'finite reactions')
    })
  })
}
for (const name of ['off-center','already-separating','already-closing']) {
  await test('energy',name,async()=>{
    const turning=name==='off-center'
    const lab=await open(pair({offset:turning ? .04 : 0}),['left','right'])
    if (!turning) {
      const j=name==='already-separating' ? .5 : -.5
      impulse(lab,'left',[-j,0,0])
      impulse(lab,'right',[j,0,0])
      step(lab)
    }
    const before=budget(latest(lab))
    trigger(lab)
    const finish=step(lab,480,f=>{
      checkStore(f,1)
      boundary(f)
      assert.equal(f.contacts.length,0)
    })
    const after=budget(finish)
    Object.assign(measurements,{before,after})
    close(after.K-before.K,1,.01,'work relative to measured initial motion')
    near(after.P,before.P,.001*after.sumP,'no additional recoil')
    close(after.h,before.h,1e-4,'angular momentum about origin')
    if (turning) {
      assert.ok(finish.parts[0].w[2]>0 && finish.parts[1].w[2]<0,'opposite rotation')
    } else {
      const speed=Math.sqrt(before.K+1)
      near(finish.parts.map(p=>p.v[0]),[-speed,speed],.01*speed,'opposed initial motion')
      close(finish.energy.work,before.K,1e-5,'external impulse work')
    }
  })
}
await test('energy','T7-single-use',async()=>{
  const design=pair(), plain=await open(design), observed=await open(design,['left','right'])
  trigger(plain)
  trigger(observed)
  trigger(observed)
  let branch
  for (let i=0;i<480;i++) {
    if (i===1 || i===240) {
      branch=await open(design,['left','right'],observed.dt,saved(observed))
      assert.deepEqual(latest(branch),latest(observed))
      trigger(branch)
    }
    if (i===2 || i===241) trigger(observed)
    const original=step(plain)
    boundary(original)
    for (const copy of branch?[observed,branch]:[observed]) {
      const f=step(copy)
      const s=checkStore(f,1)
      assert.equal(s.releases,1)
      assert.deepEqual(f.parts,original.parts)
      assert.deepEqual(f.stores,original.stores)
      assert.deepEqual(f.energy,original.energy)
      assert.deepEqual(copy.snapshot(),copy.snapshot(),'reading an event consumed it')
    }
  }
  close(budget(latest(plain)).K,1,.01,'one activation only')
})

for (const hz of [240,480]) await test('energy','release-boundaries-'+hz,async()=>{
  const design=pair({bearing:'slider'})
  design.stores[0].duration=.5
  const lab=await open(design,['left','right'],1/hz)
  boundary(latest(lab))
  trigger(lab)
  const middle=step(lab,hz/4,f=>{
    const s=checkStore(f,1)
    boundary(f)
    assert.equal(s.status,'active')
    close(s.spent,2*f.time,.01,'uniform release budget')
  })
  const half=middle.stores[0]
  close(half.remaining,.5,.005,'half-release balance')
  const checkpoint=saved(lab)
  const resumed=await open(design,['left','right'],lab.dt,checkpoint)
  const opened=await open(design,['left','right'],lab.dt,checkpoint)
  assert.deepEqual(latest(resumed),middle)
  assert.deepEqual(latest(opened),middle)
  change(opened,'detach','left-right')
  for (let i=1;i<=hz*7/4;i++) {
    if (i===2) trigger(opened)
    const cut=step(opened)
    const s=checkStore(cut,1)
    if (i===1) measurements.interruption=cut
    assert.equal(s.status,'interrupted')
    assert.equal(s.releases,1)
    close(s.remaining,half.remaining,1e-9,'no transfer to disconnected ends')
    near(cut.parts[0].v,middle.parts[0].v,1e-5,'left disconnect coasting')
    near(cut.parts[1].v,middle.parts[1].v,1e-5,'right disconnect coasting')
    const f=step(lab)
    assert.deepEqual(step(resumed),f,'mid-release reload at '+f.tick)
    boundary(f)
    if (f.tick<hz/2) assert.equal(f.stores[0].status,'active')
    else assert.equal(f.stores[0].status,'spent')
  }
  close(budget(latest(resumed)).K,1,.01,'uninterrupted net work')
})

report.end = hashes()
report.stable = json(report.start)===json(report.end)
if (!report.stable) process.exitCode=1
const passed = report.results.filter(t=>t.pass).length
writeFileSync(run+'/report.json',JSON.stringify(report,null,2))
console.log(passed+'/'+report.results.length,report.stable?'same sources':'source drift')
