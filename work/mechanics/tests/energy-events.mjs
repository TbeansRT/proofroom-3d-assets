// Run the same physics used by the webpage. The stimuli are all external
// controls, applied impulses or released connections, never a shot outcome.
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {createLab,restoreLab} from '../engine.mjs'
import {energyRigs} from '../rigs/energy.mjs'
import {rigs} from '../rigs.mjs'
import {norm,sub} from '../math.mjs'

const base=fileURLToPath(new URL('../evidence/energy-events/',import.meta.url))
mkdirSync(base,{recursive:true})
const out=mkdtempSync(base+'trial-'),rows=[]
console.log(out)
const trigger={type:'control',id:'push',on:true}
const pulse=(id='driver',j=1.4)=>({type:'impulse',id,vector:[j,0,0]})
const balance=s=>{
  assert.ok(s.remaining>=-1e-12&&s.spent>=-1e-12&&s.spent<=s.energy+1e-12)
  assert.ok(Math.abs(s.spent+s.remaining-s.energy)<1e-10)
  assert.ok(s.releases<=1)
}
async function trial(hz,name,design,steps,start,verify){
  const lab=await createLab(design,{dt:1/hz})
  const log=[],ids=[...lab.bodies.keys()],saved=[]
  const row={name,hz,steps,log,pass:false,peak:0,peakK:0,contact:0,firstHit:null}
  try{
    for(let i=0;i<steps;i++){
      for(const c of start(i,lab)??[])lab.command(c)
      lab.step()
      const f=lab.snapshot()
      assert.deepEqual(f.parts.map(p=>p.id),ids)
      for(const s of f.stores)balance(s)
      for(const c of f.contacts){
        row.peak=Math.max(row.peak,c.penetration)
        row.contact+=c.normalImpulse
        if(c.normalImpulse>0&&[c.a,c.b].includes('driver')&&[c.a,c.b].includes('shell')&&!row.firstHit)row.firstHit={tick:f.tick,speed:c.closingSpeed}
      }
      row.peakK=Math.max(row.peakK,f.energy.kinetic)
      assert.ok(Number.isFinite(f.energy.residual))
      for(const c of f.changes){
        log.push({tick:f.tick,...c})
        if(c.type==='activate'||c.type==='fracture')saved.push(lab.save())
      }
      if(!saved.length&&f.tick===steps)saved.push(lab.save())
    }
    const final=lab.snapshot()
    row.stores=final.stores;row.links=final.links;row.end=final.energy
    verify(row,final)
    // Continue in two independent worlds, including the exact first hit.
    const commands=lab.log
    for(const save of [...saved.slice(0,2),lab.save()]){
      const copy=await restoreLab(JSON.parse(JSON.stringify(save)))
      try{
        let j=save.log.length
        while(copy.tick<steps){
          while(commands[j]?.tick===copy.tick)copy.command(commands[j++].cmd)
          copy.step()
        }
        assert.deepEqual(copy.snapshot(),final)
      }finally{copy.dispose()}
    }
    row.pass=true
  }catch(e){row.error=e.stack;process.exitCode=1}
  finally{
    lab.dispose();rows.push(row)
    writeFileSync(out+'/result.json',JSON.stringify(rows,null,2))
    console.log(name,hz,row.pass?'OK':row.error,row.stores?.map(s=>[s.status,s.remaining,s.impulse]))
  }
}
function untouched({stores:[s],links}){
  assert.equal(s.releases,0);assert.equal(s.spent,0)
  assert.equal(s.remaining,s.energy);assert.ok(links.includes('bond'))
}
function fired({log,end,links,stores:[s],firstHit}){
  assert.ok(firstHit&&firstHit.speed>=.36)
  assert.equal(firstHit.tick,log.find(c=>c.type==='activate').tick)
  for(const name of ['activate','spent','fracture'])assert.equal(log.filter(c=>c.type===name).length,1)
  assert.equal(s.event,1);assert.equal(s.status,'spent')
  assert.ok(s.spent>0&&s.remaining>=0)
  assert.ok(Math.abs(s.measured-s.spent)<s.energy*3e-5)
  assert.ok(!links.includes('bond'))
  assert.ok(Math.abs(end.residual)<.01*(end.initial+Math.abs(end.work)),JSON.stringify(end))
}
for(const hz of [240,480]){
  const [a,b]=structuredClone(energyRigs)
  await trial(hz,'rest',a,hz,()=>[],untouched)
  await trial(hz,'weak-contact',a,hz*3,i=>i?[]:[pulse('driver',.08)],r=>{
    untouched(r);assert.ok(r.firstHit&&r.firstHit.speed>0&&r.firstHit.speed<.36)
  })
  const miss=structuredClone(a)
  miss.stores[0].sensor={...miss.stores[0].sensor,center:[-.421,.16,0],radius:.005}
  await trial(hz,'off-site',miss,hz*.5,i=>i?[]:[trigger],r=>{
    untouched(r);assert.ok(r.firstHit&&r.firstHit.speed>.36)
  })
  await trial(hz,'held-trigger',a,hz*2,i=>i?[]:[trigger],fired)
  await trial(hz,'impact-without-key',a,hz,i=>i?[]:[pulse()],fired)
  await trial(hz,'unplugged',a,hz,i=>i?[]:[trigger,{type:'detach',id:'bond'}],r=>{
    const [s]=r.stores
    assert.equal(s.releases,1);assert.equal(s.status,'interrupted');assert.equal(s.remaining,s.energy)
    assert.equal(s.impulse,0);assert.ok(!r.links.includes('bond'))
  })
  const pair=structuredClone(a)
  for(const p of structuredClone(a.parts)){
    p.id='second-'+p.id;p.p[1]+=1.2
    pair.parts.push(p)
  }
  const prefix=q=>({...structuredClone(q),id:'second-'+q.id,a:'second-'+q.a,b:'second-'+q.b})
  pair.links.push(prefix(a.links[0]))
  const s=prefix(a.stores[0]);s.link='second-bond';s.sensor.on='second-shell'
  pair.stores.push(s)
  await trial(hz,'two-independent-events',pair,hz,i=>!i?[pulse()]:i===hz/2?[pulse('second-driver')]:[],r=>{
    assert.deepEqual(r.stores.map(s=>s.event),[1,2])
    assert.equal(r.log.filter(e=>e.type==='fracture').length,2)
    const events=r.log.filter(e=>e.type==='activate')
    assert.equal(events.length,2);assert.ok(events[0].tick<hz/2&&events[1].tick>hz/2)
  })
  const start=i=>i===0||i===hz/2?[{type:'activate',id:'pair'}]:[]
  await trial(hz,'rated-free',b,hz,start,r=>{
    const [s]=r.stores
    assert.ok(s.remaining<.015&&Math.abs(s.measured-s.spent)<.0001)
    assert.ok(r.log.some(c=>c.type==='unused'))
  })
  const blocked=structuredClone(b)
  blocked.parts[2].p[0]=-.5375
  blocked.parts[3].p[0]=.5375
  await trial(hz,'rated-stall',blocked,hz,start,r=>{
    const [s]=r.stores
    assert.ok(r.contact>1&&r.peakK<1e-5)
    assert.ok(s.remaining>1.499&&s.spent<.001)
    assert.ok(Math.abs(s.impulse-35*.32)<1e-5)
  })
  const sorter=structuredClone(rigs[5])
  const [left,right]=['small','second'].map(id=>sorter.parts.find(p=>p.id===id))
  const n=sub(right.p,left.p)
  sorter.stores=[{id:'assist',energy:.003,duration:.012,a:left.id,b:right.id,
    pa:n.map(x=>x*left.shape.radius/norm(n)),pb:n.map(x=>-x*right.shape.radius/norm(n)),
    source:'两球之间的双向有限储能对照'}]
  await trial(hz,'independent-machine',sorter,hz*2,i=>i===hz/2||!i?[{type:'activate',id:'assist'}]:[],r=>{
    assert.equal(r.stores[0].releases,1);assert.ok(r.stores[0].spent>.0029)
    assert.ok(r.contact>0&&r.log.some(e=>e.type==='unused'))
  })
}
console.log(rows.filter(r=>r.pass).length+'/'+rows.length)
