// node tests/timestep.mjs evidence/rigs/<run>. Reuse the recorded world-space
// hand targets. A different trajectory must not silently change an input.
import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {createLab} from '../engine.mjs'
import {norm,sub} from '../math.mjs'

const root=resolve(process.argv[2])
const baseline=JSON.parse(readFileSync(join(root,'report.json')))
assert.ok(!baseline.drift.length&&baseline.results.every(r=>r.pass))
for(const [url,hash] of Object.entries(baseline.start))assert.equal(createHash('sha256').update(readFileSync(new URL(url))).digest('hex'),hash)
const dir=mkdtempSync(join(root,'T6-'))
console.log(dir)
const results=[]
function row(){
  return {count:0,max:null,first:{},operations:[],peakEnergy:0,maxResidual:0}
}
function sample(out,f){
  out.count++
  for(const c of f.contacts){
    const key=JSON.stringify([c.a,c.b].sort())
    if(c.normalImpulse&&!out.first[key])out.first[key]={tick:f.tick,normalImpulse:c.normalImpulse}
    if(!out.max||out.max.depth<c.penetration)out.max={key,depth:c.penetration,tick:f.tick}
  }
  for(const c of f.changes)out.operations.push([f.tick,c.type,c.id])
  out.maxResidual=Math.max(out.maxResidual,Math.abs(f.energy.residual))
  out.peakEnergy=Math.max(out.peakEnergy,f.energy.kinetic)
}
// Re-run the 240 Hz input too and timestamp the actual solver interval
// which supplied each normal impulse. Two hits in one rendered tick may
// occur in different intervals. The wrapper below only reads sample().
function substeps(lab,record){
  const observe=lab.sample.bind(lab)
  let elapsed=0
  lab.sample=()=>{
    if(!lab.intervals)elapsed=0
    const contacts=observe()
    for(const c of contacts)if(c.normalImpulse){
      const key=JSON.stringify([c.a,c.b].sort())
      if(!record.first[key])record.first[key]={tick:lab.tick+1,sub:lab.intervals,at:lab.time+elapsed,h:lab.world.timestep,normalImpulse:c.normalImpulse}
    }
    elapsed+=lab.world.timestep
    return contacts
  }
}
async function compare(input,test){
  const {design,dt,events,frames}=input
  assert.equal(dt,1/240)
  const lab=await createLab(design,{dt:dt/2}),base=row(),half=row()
  const original=await createLab(design,{dt})
  substeps(original,base);substeps(lab,half)
  let next=0,maxPosition=0,endPosition=0,maxKey
  try{
    for(const f of frames){
      if(f.tick){
        while(events[next]?.tick===f.tick-1)original.command(events[next++].cmd)
        original.step()
      }
      assert.equal(JSON.stringify(original.contacts),JSON.stringify(f.contacts))
      sample(base,f)
    }
    next=0
    for(let tick=0;tick<=2*(frames.length-1);tick++){
      if(tick){
        while(events[next]?.tick*2===tick-1)lab.command(events[next++].cmd)
        lab.step()
      }
      const f=lab.snapshot()
      assert.ok(Number.isFinite(f.energy.kinetic+f.energy.residual))
      sample(half,f)
      if(tick%2)continue
      const prev=frames[tick/2]
      endPosition=0
      for(const body of f.parts){
        const p=prev.parts[body.id]
        if(!p)continue
        const d=norm(sub(p.com,body.com))
        endPosition=Math.max(endPosition,d)
        if(d>maxPosition){maxPosition=d;maxKey=[tick,body.id]}
      }
    }
    assert.equal(next,events.length)
    const order=o=>Object.keys(o.first).sort((a,b)=>o.first[a].at-o.first[b].at||a.localeCompare(b,'en'))
    const aa=order(base),bb=order(half)
    const diffs=[]
    for(const key of new Set([...aa,...bb])){
      if(aa.indexOf(key)===bb.indexOf(key))continue
      const a=base.first[key]?.tick,b=half.first[key]?.tick
      diffs.push({key,step240:a??null,step480:b??null})
    }
    const changes=JSON.stringify(base.operations.map(([t,...o])=>o))!==JSON.stringify(half.operations.map(([t,...o])=>o))
    results.push({test,base,half,maxPosition,maxKey,endPosition,changes,diffs})
  }finally{lab.dispose();original.dispose()}
}
for(const r of baseline.results){
  if(r.id.endsWith('geometry'))continue
  const list=JSON.parse(gunzipSync(readFileSync(join(root,r.id+'.json.gz'))))
  for(const [i,t] of list.entries())await compare(t,r.id+'-'+(i+1))
  writeFileSync(join(dir,'results.json'),JSON.stringify(results,null,2))
}
for(const r of results.filter(r=>r.changes||r.diffs.length))console.log(r.test,r.diffs.length,JSON.stringify(r.diffs.slice(0,3)))
console.log(results.length,'traces',results.filter(r=>!r.diffs.length).length,'same first contact order',results.filter(r=>r.changes).length,'different actions')
