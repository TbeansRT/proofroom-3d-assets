// node work/mechanics/tests/material-rigs.mjs [geometry] [M1|M2|M3]
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {add,sub,norm,rotate,inv,xyz} from '../math.mjs'
import {materialRigs} from '../rigs/materials.mjs'

const engine=process.env.RIG_ENGINE?pathToFileURL(process.env.RIG_ENGINE):new URL('../engine.mjs',import.meta.url)
const {createLab,restoreLab}=await import(engine.href)
const hashes=()=>{
  const files=['engine','links','inputs','geometry','math','blueprint','timing','materials','record','energy','stores','turned','solver','native/solver'].map(name=>new URL(name+'.mjs',engine))
  files.push(new URL('../rigs/materials.mjs',import.meta.url),new URL(import.meta.url))
  return Object.fromEntries(files.filter(existsSync).map(path=>[path.href,createHash('sha256').update(readFileSync(path)).digest('hex')]))
}
const base=fileURLToPath(new URL('../evidence/material-rigs/',import.meta.url))
mkdirSync(base,{recursive:true})
const run=mkdtempSync(base+new Date().toISOString().replace(/[:.]/g,'-')+'-')
const args=process.argv.slice(2),report={start:hashes(),args,results:[]}
const flush=()=>writeFileSync(run+'/report.json',JSON.stringify(report,null,2))
console.log(run)
async function check(name,test){
  const row={name,pass:false},traces=[]
  try{
    await test(row,traces)
    row.pass=true
  }catch(err){
    row.error=err.stack
    process.exitCode=1
  }finally{
    if(traces.length){
      row.file=name+'.json.gz'
      writeFileSync(run+'/'+row.file,gzipSync(JSON.stringify(traces)))
    }
    report.results.push(row)
    flush()
    console.log(name,row.pass?'OK':row.error)
  }
}
const at=(p,r)=>add(p.p,rotate(p.q,r))
const separation=(l,p)=>norm(sub(at(p[l.a],l.pa),at(p[l.b],l.pb)))
const angle=(l,p)=>{
  const [x,y]=rotate(inv(p[l.a].q),rotate(p[l.b].q,[1,0,0]))
  return Math.atan2(y,x)
}
async function initial(d,r){
  const l=await createLab(d)
  try{
    const entries=[...l.bodies.values()],state=Object.fromEntries(l.snapshot().parts.map(p=>[p.id,p]))
    const rows=Object.values(state)
    r.parts={};r.links={};r.pairs=0;r.touch=[]
    for(const [i,e] of entries.entries()){
      const m=e.body.mass(),theory=e.volume*e.density,I=xyz(e.body.principalInertia())
      r.parts[e.spec.id]={mass:m,theory,inertia:I,shapes:e.colliders.length}
      assert.ok(m>0&&Math.abs(m-theory)/theory<1e-4&&I.every(x=>x>0),'质量或惯量不符 '+e.spec.id)
      assert.equal(!!e.spec.fixed,e.body.isFixed())
      for(const b of entries.slice(i+1))for(const c of e.colliders)for(const q of b.colliders){
        r.pairs++
        const pair=c.contactCollider(q,.016)
        if(pair)r.touch.push({a:e.spec.id,b:b.spec.id,gap:pair.distance})
      }
    }
    for(const link of d.links){
      const gap=separation(link,state),twist=angle(link,state)
      r.links[link.id]={gap,twist}
      assert.ok(link.source&&link.name&&l.linked(link.id),'缺少连接来源 '+link.id)
      assert.ok(Math.abs(gap-(link.rest??0))<1e-6&&Math.abs(twist)<1e-6,'接合点不符 '+link.id)
    }
    assert.equal(rows.length,d.parts.length)
    assert.ok(r.touch.every(c=>c.gap>=-1e-6),'初态实体交错')
    writeFileSync(run+'/'+d.id+'-initial.json',JSON.stringify(d,null,2))
  }finally{l.dispose()}
}
const has=(c,a,b)=>c.a===a&&c.b===b||c.a===b&&c.b===a
const hit=(f,a,b)=>f.contacts.some(c=>has(c,a,b)&&c.normalImpulse>0)
const support=f=>f.contacts.filter(c=>[c.a,c.b].includes('support')&&[c.a,c.b].some(k=>k.startsWith('leaf')))
  .reduce((s,c)=>s+c.normalImpulse,0)
async function trace(d,traces,n,events={},saveTick=0,hz=240){
  const l=await createLab(d,{dt:1/hz})
  const frames=[],row={design:d,dt:l.dt,frames,events}
  traces.push(row)
  try{
    for(let i=0;i<=n;i++){
      if(i){
        for(const command of events[i-1]??[])l.command(command)
        l.step()
      }
      const {tick,parts,links,contacts,changes,wear,seams,bends,loss,energy,numerical,transfers,intervals}=l.snapshot(),p=Object.fromEntries(parts.map(s=>[s.id,s]))
      const bend=d.links.filter(b=>b.bend&&links.includes(b.id))
      const states=Object.fromEntries(bends)
      const angles=bend.map(link=>angle(link,p)-states[link.id].rest)
      const elastic=bend.reduce((sum,b,j)=>sum+.5*b.bend.stiffness*angles[j]**2,0)
      const springs=d.links.filter(b=>b.type==='spring'&&links.includes(b.id))
      const stored=springs.reduce((sum,s)=>sum+.5*s.stiffness*(separation(s,p)-s.rest)**2,elastic)
      const gravity=parts.reduce((s,v)=>s+9.81*v.com[1]*v.mass,0)
      const kinetic=parts.reduce((s,v)=>s+v.kinetic,0)
      const gap=Math.max(0,...bend.map(b=>separation(b,p)))
      const f={tick,p,links,contacts,changes,wear,seams,bends,loss,angles,stored,gravity,kinetic,gap,work:l.work,energy,numerical,transfers,intervals}
      frames.push(f)
      assert.ok(Number.isFinite(kinetic+gravity+stored),'非有限能量 '+tick)
      assert.ok(gap<.025,'连接锚点残差超过 .025 m 于 '+tick)
      if(i===saveTick)row.save=l.save()
    }
    return frames
  }finally{l.dispose()}
}
const detach=id=>({type:'detach',id})
const wear=on=>({type:'wear',on})
const control=(id,on)=>({type:'control',id,on})
async function replay(row){
  const l=await restoreLab(JSON.parse(JSON.stringify(row.save)))
  try{
    for(const f of row.frames.slice(l.tick)){
      if(l.tick!==f.tick){for(const o of row.events[f.tick-1]??[])l.command(o);l.step()}
      const s=l.snapshot()
      assert.deepEqual(s.links,f.links,'重载连接错误 '+f.tick)
      assert.deepEqual(s.parts,Object.values(f.p),'重载状态错误 '+f.tick)
      for(const field of ['wear','seams','bends','loss','energy','numerical','transfers'])assert.deepEqual(s[field],f[field],'重载材料记录错误 '+field+' '+f.tick)
    }
    return row.frames.length-row.save.tick
  }finally{l.dispose()}
}
const peak=(frames,get)=>Math.max(...frames.map(get))
const mean=(frames,get)=>frames.reduce((n,f)=>n+get(f),0)/frames.length
async function seat(d,r,traces){
  const events={120:[control('down',true)],200:[control('down',false)],420:[detach('seat')]}
  const frames=await trace(d,traces,930,events,475)
  const loads=frames.filter(f=>support(f)>0)
  const before=frames.slice(330,420),after=frames.slice(820)
  r.first=loads[0]?.tick;r.last=loads.at(-1)?.tick
  const secondary=frames.filter(f=>hit(f,'support','weight'))
  r.seatWeight={first:secondary[0]?.tick,last:secondary.at(-1)?.tick,steps:secondary.length}
  r.anchorError=peak(frames,f=>f.gap)
  r.supportedY=mean(before,f=>f.p.weight.p[1]);r.freeY=mean(after,f=>f.p.weight.p[1])
  r.beforeN=mean(before,support)*240;r.afterN=mean(after,support)*240
  r.peakStored=peak(frames,f=>f.stored)
  r.seatY=after.at(-1).p.support.p[1]
  assert.ok(r.first<120&&r.beforeN>0,'支承未接触')
  assert.ok(r.afterN===0&&r.last<820&&r.freeY<r.supportedY-.06,'拆托后无下沉或仍有支承')
  assert.ok(!after.at(-1).links.includes('seat')&&after.every(f=>f.links.includes('load')),'托座或负载连接有误')
  assert.ok(after.some(f=>hit(f,'support','floor')),'托座未落到台面')
  r.replay=await replay(traces[0])
}
async function unload(d,r,traces){
  const joints=d.links.filter(l=>l.bend)
  const id=joints[Math.floor(joints.length/2)].id
  const frames=await trace(d,traces,230,{0:[detach('seat'),control('lift',true)],96:[detach(id),control('lift',false)]},112)
  const s=Object.fromEntries(frames[96].bends)[id],l=joints.find(l=>l.id===id)
  r.removed=frames[97].loss.removed-frames[96].loss.removed
  r.strain=.5*l.bend.stiffness*(s.angle-s.rest)**2
  r.endGap=separation(l,frames.at(-1).p)
  assert.ok(r.strain>0&&Math.abs(r.removed-r.strain)<1e-8,'卸载耗能和原弹性势能不符')
  assert.ok(r.endGap>.005&&frames.slice(97).every(f=>!f.links.includes(id)&&!Object.fromEntries(f.bends)[id].torque),'解除后弯矩残留')
  assert.ok(frames.slice(97).every(f=>joints.every(j=>j.id===id||f.links.includes(j.id))),'相邻接头丢失')
  r.replay=await replay(traces[0])
}
async function flexibility(d,r,traces){
  const variants=[['stock',1],['stiff',1.8]]
  for(const [name,k] of variants){
    const variant=structuredClone(d)
    for(const l of variant.links)if(l.bend)l.bend.stiffness*=k
    const frames=await trace(variant,traces,820,{0:[detach('seat')]})
    r[name]={maxDrop:peak(frames,f=>.31-f.p.weight.p[1]),meanDrop:mean(frames.slice(240),f=>.31-f.p.weight.p[1]),
      stored:peak(frames,f=>f.stored),maxGap:peak(frames,f=>f.gap)}
  }
  assert.ok(r.stiff.meanDrop<r.stock.meanDrop&&r.stiff.maxDrop<r.stock.maxDrop,'刚度增加后挠度未减小')
}
async function breakage(d,r,traces){
  for(const mode of ['intact','strong','wearOff']){
    const variant=structuredClone(d)
    if(mode==='strong')variant.links.find(l=>l.id==='seam').fracture.energy*=1000
    const events=mode==='wearOff'?{0:[wear(false)]}:{}
    if(mode==='intact')events[145]=[wear(false),{type:'attach',id:'seam'}]
    const frames=await trace(variant,traces,500,events,160)
    const first=frames.find(f=>hit(f,'anvil','right'))
    const split=frames.find(f=>!f.links.includes('seam'))
    const floor=id=>frames.find(f=>hit(f,id,'floor'))?.tick
    const mass=f=>f.p.left.mass+f.p.right.mass+f.p.eye.mass
    const row=r[mode]={first:first?.tick,broken:split?.tick??null,leftHit:floor('left'),rightHit:floor('right'),
      change:split?.changes,initial:mass(frames[0]),final:mass(frames.at(-1))}
    assert.ok(first&&row.initial===row.final&&frames.every(f=>f.links.includes('eyeSeat')&&f.links.includes('tether')),'撞击或邻件质量和连接异常')
    const prev=frames[first.tick-1]
    const mechanical=f=>f.kinetic+f.gravity+f.stored
    row.lost=mechanical(prev)-mechanical(first)
    row.accounted=Object.keys(first.loss).reduce((t,k)=>t+first.loss[k]-prev.loss[k],0)
    row.unaccounted=row.lost-row.accounted
    if(first.energy){
      row.numerical=first.energy.numerical-prev.energy.numerical
      row.residual=row.unaccounted-row.numerical
      row.transfers=first.transfers
      row.end=frames.at(-1).energy
      assert.ok(Math.abs(row.residual-(first.energy.residual-prev.energy.residual))<1e-8,'独立能量核算不符')
    }
    row.normal=first.loss.impact+first.loss.fracture-prev.loss.impact-prev.loss.fracture
    // A fractured specimen can lose a different amount at the second contact
    // in this same tick. Only the first solved interval is shared.
    const loads=first.contacts.filter(c=>c.normalImpulse>0&&c.closingSpeed>0&&c.normalLoss>0)
    if(loads.length){
      row.intervalLosses=loads.map(c=>c.normalLoss)
      const measured=row.intervalLosses.reduce((t,j)=>t+j,0)
      assert.ok(Math.abs(measured-row.normal)<1e-8,'正向接触损失与冲击和断裂功合计不符')
      if(mode==='strong')assert.equal(row.intervalLosses[0],r.intact.intervalLosses[0],'首次受力子步在接缝断裂前已有差异')
    }
    if(mode!=='strong'){
      assert.ok(split&&split.tick>=first.tick,'接缝未按冲击破开')
      assert.ok(frames.slice(split.tick).every(f=>!f.links.includes('seam')),'旧缝复活')
      assert.equal(frames.at(-1).loss.fracture,d.links.find(l=>l.fracture).fracture.energy)
      assert.equal(frames.flatMap(f=>f.changes).filter(c=>c.type==='fracture').length,1)
      if(mode==='intact')assert.ok(frames[146].changes.some(c=>c.type==='broken'&&c.id==='seam'),'破裂接缝误允许再接')
      assert.ok(row.leftHit&&row.rightHit,'两碎件未分别碰台')
      row.replay=await replay(traces.at(-1))
    }else assert.ok(!split,'对照接缝意外断裂 '+mode)
  }
}
async function yielding(d,r,traces){
  const events={60:[control('lift',true)],182:[control('lift',false)]}
  for(const name of ['normal','strong']){
    const variant=structuredClone(d),root=variant.links.find(l=>l.id==='root')
    if(name==='strong')root.bend.yieldTorque=500
    const frames=await trace(variant,traces,500,events,157)
    const state=f=>Object.fromEntries(f.bends).root
    const pressed=frames.slice(350).map(f=>f.contacts.filter(c=>has(c,'shoe','strip')).reduce((s,c)=>s+c.normalImpulse,0))
    const final=frames.at(-1),b=state(final)
    const sample=r[name]={peak:peak(frames,f=>state(f).angle),rest:b.rest,plastic:b.plastic,loss:final.loss.plastic,
      upper:frames.find(f=>hit(f,'arm','top'))?.tick,recontact:frames.find(f=>f.tick>182&&hit(f,'shoe','strip'))?.tick,
      loadN:240*mean(pressed,n=>n),yield:frames.find(f=>f.changes.some(e=>e.type==='yield'))?.tick??null}
    assert.ok(sample.upper&&sample.recontact&&sample.loadN>0,'未碰上挡或未重新落在滑板')
    assert.ok(frames.slice(90,182).every(f=>!hit(f,'shoe','strip')),'抬高后原托面仍有反力')
    assert.ok(Math.abs(root.bend.yieldTorque*b.plastic-sample.loss)<1e-8,'不可逆弯曲功不符')
    if(name==='normal'){
      assert.ok(sample.yield&&sample.rest>0&&frames.slice(182).every(f=>state(f).rest===sample.rest),'卸载后自然角不符')
      sample.replay=await replay(traces.at(-1))
    }else assert.ok(!sample.yield&&!sample.plastic&&!sample.rest,'高屈服基准残留塑性变形')
  }
  assert.ok(r.normal.loadN<r.strong.loadN,'屈服后落回滑板的压力没有减少')
}
async function abrasion(d,r,traces){
  for(const mode of ['on','paused','off']){
    const events={60:[control('left',true)],182:[control('left',false),control('right',true)],366:[control('right',false)]}
    if(mode==='paused')events[182].push(wear(false))
    if(mode==='off')events[0]=[wear(false)]
    const frames=await trace(d,traces,440,events,241)
    const end=frames.at(-1),middle=frames[182]
    const row=r[mode]={slip:end.loss.slip,initialSlip:middle.loss.slip,
      left:frames.find(f=>hit(f,'strip','end0'))?.tick,right:frames.find(f=>hit(f,'strip','end1'))?.tick}
    assert.ok(row.left&&row.right&&row.slip>row.initialSlip&&row.initialSlip>0,'未往返真实端挡或滑动不耗能')
    for(const key of ['strip','shoe']){
      const s=middle.p[key].surface,t=end.p[key].surface
      const m=d.materials[d.parts.find(p=>p.id===key).material]
      row[key]={before:s,after:t}
      assert.ok(t.heat>s.heat&&t.heat>0&&Math.abs(t.temperatureRise-t.heat/(end.p[key].mass*m.specificHeat))<1e-9,'温升和比热不符')
      if(mode==='off')assert.ok(frames.every(f=>!f.p[key].surface.wear),'禁用磨损后出现新增磨损')
      else if(mode==='paused')assert.ok(s.wear>0&&frames.slice(182).every(f=>f.p[key].surface.wear===s.wear),'关停后磨损未保留')
      else assert.ok(t.wear>s.wear&&s.wear>0&&t.friction<m.friction,'磨耗与表面摩擦无变化')
    }
    if(mode==='paused')row.replay=await replay(traces.at(-1))
  }
}
for(const d of materialRigs){
  if(args.some(s=>/^M\d$/.test(s))&&!args.includes(d.id))continue
  await check(d.id+'-geometry',r=>initial(d,r))
  if(args.includes('geometry'))continue
  if(d.id==='M1'){
    await check('M1-seat',(r,t)=>seat(d,r,t))
    await check('M1-flex',(r,t)=>flexibility(d,r,t))
    await check('M1-release',(r,t)=>unload(d,r,t))
  }else if(d.id==='M2')await check('M2-impact',(r,t)=>breakage(d,r,t))
  else if(d.id==='M3'){
    await check('M3-yield',(r,t)=>yielding(d,r,t))
    await check('M3-wear',(r,t)=>abrasion(d,r,t))
  }
}
report.end=hashes()
report.drift=Object.keys(report.start).filter(k=>report.start[k]!==report.end[k])
flush()
if(report.drift.length)console.warn('本轮源文件发生变更',report.drift)
