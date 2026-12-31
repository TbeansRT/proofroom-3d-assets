import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {createLab,restoreLab} from '../../../engine.mjs'
import {createTape,capture,releaseInputs,restoreSession} from '../../../studio/session.mjs'

const root=path.dirname(fileURLToPath(import.meta.url))
const dir=fs.mkdtempSync(path.join(root,'session-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'))
console.log(dir)
const write=(f,data)=>fs.writeFileSync(path.join(dir,f+'.json'),JSON.stringify(data,null,2))
const sha=x=>createHash('sha256').update(x).digest('hex')
const report={checks:[],session:sha(fs.readFileSync(path.join(root,'../../../studio/session.mjs')))}
const passed=name=>{report.checks.push(name);write('report',report);console.log(name)}
const realFile=path.join(root,'../../../migration/blueprints/C049.json')
const zero=[0,0,0]
const design={version:1,id:'fixture',name:'双块试验',revision:7,selected:'B',gravity:zero,
  parts:[{id:'A',p:[-.45,0,0],shape:{type:'box',size:[.06,.05,.05]},mass:.4},
    {id:'B',p:[.45,0,0],shape:{type:'ball',radius:.02},mass:.36}],
  stores:[{id:'蓄能',source:'双块试验',a:'A',b:'B',pa:zero,pb:zero,energy:.001,duration:.04}],
  controls:[{id:'推力',body:'A',type:'force',vector:[0,1,0]}]}
const hash=sha(JSON.stringify(design))
const body=(o=design)=>({design:o,hash:sha(JSON.stringify(o)),restoreLab})
const serialize=x=>JSON.parse(JSON.stringify(x))
const same=(a,b)=>assert.equal(sha(JSON.stringify(a)),sha(JSON.stringify(b)))
const labs=[]
async function create(d=design){const l=await createLab(d);labs.push(l);return l}
async function recover(e,options=body()){const r=await restoreSession(serialize(e),options);labs.push(r.lab);return r}
const start=l=>{const t=createTape(l);t.push(l.snapshot());return t}
const step=(l,t)=>{l.step();return t.push(l.snapshot())}
const control=(on,key)=>({type:'control',id:'推力',key,on})
const grab=(key)=>({type:'grab',key,id:'B',point:zero,target:[.453,0,0]})
try {
  const lab=await create(),tape=start(lab)
  lab.command(control(true,'space'))
  const first=capture(lab,tape,{hash,selected:'B'})
  const restored=await recover(first)
  assert.ok(!Object.hasOwn(first.save,'design'))
  assert.deepEqual(restored.lab.pending,[control(true,'space'),control(false,'space')])
  releaseInputs(restored.lab)
  assert.equal(restored.lab.pending.length,2)
  restored.lab.step()
  assert.equal(restored.lab.snapshot().energy.kinetic,0)
  passed('未步进存档恢复松手，重复清理不叠加')
  lab.command(control(true,'pointer1'))
  lab.command(grab(101))
  lab.command(grab(102))
  step(lab,tape)
  lab.command(control(false,'space'))
  lab.command({type:'letGo',key:102})
  lab.command(grab(103))
  const both=capture(lab,tape,{hash,selected:'A',full:true})
  const restoredBoth=await recover(both)
  assert.deepEqual(restoredBoth.lab.pending.slice(-3),[{type:'letGo',key:101},{type:'letGo',key:103},control(false,'pointer1')])
  releaseInputs(lab);step(lab,tape);restoredBoth.lab.step()
  same(restoredBoth.lab.snapshot(),lab.snapshot())
  assert.equal(restoredBoth.lab.hands.size,0)
  assert.equal(restoredBoth.lab.pressing.get('推力').size,0)
  passed('并行输入、按键释放和首个恢复步完全一致')
  while(lab.tick<7)step(lab,tape)
  lab.command({type:'activate',id:'蓄能'})
  const trigger=step(lab,tape)
  assert.equal(trigger.stores[0].releases,1)
  while(lab.tick<156)step(lab,tape)
  lab.command({type:'wear',on:false})
  while(lab.tick<3200)step(lab,tape)
  const latest=lab.snapshot(),info=tape.info()
  report.events=info.events
  const activation=info.events.find(e=>e.text.includes('激活'))
  assert.equal(activation.tick,8)
  assert.equal(tape.at(7).stores[0].releases,0)
  same(tape.at(8),trigger)
  assert.equal(tape.at(9).stores[0].releases,1)
  assert.equal(tape.at(313),null)
  assert.equal(tape.next(313),321)
  assert.equal(tape.at(tape.previous(313)).stores[0].releases,1)
  assert.throws(()=>capture(lab,tape,{hash,tick:313}),/快照/)
  passed('3200 步后仍能回看激活前后，缺帧不补造')
  const branch=capture(lab,tape,{hash,selected:'B',tick:8})
  assert.ok(branch.save.log.every(r=>r.tick<8))
  assert.deepEqual(branch.save.pending,[])
  assert.equal(branch.save.checkpoint.wear,true)
  assert.equal(latest.wear,false)
  const past=await recover(branch)
  same(past.lab.snapshot(),trigger)
  past.lab.step();same(past.lab.snapshot(),tape.at(9))
  same(latest,lab.snapshot())
  passed('历史分支重放不借用新状态，原试验保持')
  const compact=capture(lab,tape,{hash,selected:'A'})
  const progress=[]
  const current=await recover(compact,{...body(),progress:(tick,total)=>progress.push([tick,total])})
  report.progress=progress
  assert.equal(progress[0][0],0)
  assert.equal(progress.at(-1)[0],3200)
  assert.ok(progress.length>20)
  assert.deepEqual(current.tape.info(),info)
  for(let tick=0;tick<=3200;tick++)same(current.tape.at(tick),tape.at(tick))
  passed('原始与重载 3201 步保留快照逐项一致，长档进度完整')
  const wrong=serialize(compact)
  wrong.save.checkpoint.parts[0].v[0]+=1
  await assert.rejects(()=>recover(wrong),/不符/)
  await assert.rejects(()=>recover({...compact,revision:9}),/版本/)
  await assert.rejects(()=>recover({...compact,hash:'9'.repeat(64)}),/版本/)
  const changed=serialize(both)
  changed.save.design.gravity=[0,-1,0]
  await assert.rejects(()=>recover(changed),/不一致/)
  same(latest,lab.snapshot())
  passed('检查帧、版本、哈希、内嵌蓝图错配全部拒收')
  const toolDesign=structuredClone(design)
  toolDesign.fixture={body:'A',point:zero,source:'双块试验柔性握持'}
  for(const p of toolDesign.parts)p.mount={kind:'L',ends:[],links:[],point:zero,direction:[0,-1,0]}
  const toolLab=await create(toolDesign),toolTape=start(toolLab)
  toolLab.command({type:'pull',mode:'remove',id:'B'})
  step(toolLab,toolTape)
  const tool=capture(toolLab,toolTape,{hash:body(toolDesign).hash,selected:'B',full:true})
  assert.equal(tool.save.checkpoint.held,true)
  assert.equal(tool.save.checkpoint.tool.id,'B')
  const toolBack=await recover(tool,body(toolDesign))
  assert.equal(toolBack.lab.pending.length,0)
  same(step(toolLab,toolTape),step(toolBack.lab,toolBack.tape))
  passed('保留实际工具牵引与握持，恢复后首步同步')
  const source=fs.readFileSync(realFile)
  const game=JSON.parse(source)
  const l=await create(game),t=start(l)
  const options={selected:game.selected,hash:sha(source)}
  const full=capture(l,t,{...options,full:true})
  const small=capture(l,t,options)
  const b={design:game,hash:options.hash,restoreLab}
  same((await recover(small,b)).lab.snapshot(),l.snapshot())
  same((await recover(full,b)).lab.snapshot(),l.snapshot())
  report.game={hash:options.hash,kits:l.bodies.size,full:Buffer.byteLength(JSON.stringify(full)),small:Buffer.byteLength(JSON.stringify(small))}
  assert.ok(report.game.full>20e6&&report.game.small<report.game.full/100)
  passed('实际蓝图完整与紧凑记录均能重载第零步')
} catch(e){report.error=e.stack.slice(0,1800);write('report',report);console.error(report.error);process.exitCode=1}
finally{for(const lab of labs)lab.dispose()}