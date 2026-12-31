// Private feasibility probe. Does not write poses, change engine code, or read external snapshots.
import {readFileSync as read,writeFileSync as write,mkdtempSync} from 'node:fs'
import {join,dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {isDeepStrictEqual as equal} from 'node:util'
import {serialize,deserialize} from 'node:v8'
import {gzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {createLab} from '../../../engine.mjs'
import {releaseInputs} from '../../../studio/session.mjs'
import {captureJS,cold} from './cache-state.mjs'
const here=dirname(fileURLToPath(import.meta.url)),base=resolve(here,'../../..')
const dir=mkdtempSync(join(here,'cache-'+new Date().toISOString().replace(/[.:]/g,'-')+'-'))
console.log(dir)
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const reads=()=>Object.fromEntries(['engine.mjs','islands.mjs','timing.mjs','links.mjs','inputs.mjs','handling.mjs','native/solver.mjs','stores.mjs','materials.mjs','studio/session.mjs'].map(name=>[name,hash(read(join(base,name)))]))
const source=resolve(process.argv[2]??join(here,'offline-2026-12-30T16-29-12-443Z-f08iU6/space-post-release.json'))
const raw=read(source),trial=JSON.parse(raw).save,d=trial.design
const report={sha:reads(),script:hash(read(fileURLToPath(import.meta.url))),source,hash:hash(raw),cases:[]}
const keep=()=>write(join(dir,'report.json'),JSON.stringify(report,null,2))
function diff(a,b,path=''){
  if(Object.is(a,b))return
  if(!a||!b||typeof a!=='object'||typeof b!=='object')return {path,a,b}
  for(const k of new Set([...Object.keys(a),...Object.keys(b)])){
    const x=diff(a[k],b[k],path+'.'+k)
    if(x)return x
  }
}
const check=(a,b)=>equal(a,b)?true:diff(a,b)??false
const advance=(lab,cmds=[])=>{for(const o of cmds)lab.command(o);lab.step()}
async function probe(name,commands,ticks,following,release=false){
  const lab=await createLab(d,{dt:trial.dt})
  const row={name,ticks,following,release,steps:[]}
  report.cases.push(row)
  let clone
  try{
    const tape=[lab.snapshot()]
    const mutations=()=>commands.filter(o=>o.tick===lab.tick).map(o=>o.cmd)
    for(let t=0;t<ticks;t++){advance(lab,mutations());tape.push(lab.snapshot())}
    const start=performance.now(),data=lab.world.takeSnapshot(),nativeMs=performance.now()-start
    const a=performance.now(),js=serialize(captureJS(lab)),jsMs=performance.now()-a
    const b=performance.now(),z=gzipSync(data,{level:1}),zipMs=performance.now()-b
    const frames=Buffer.from(JSON.stringify(tape))
    Object.assign(row,{native:data.length,nativeMs,js:js.length,jsMs,gzip:z.length,zipMs,jsGzip:gzipSync(js,{level:1}).length,
      history:frames.length,historyZip:gzipSync(frames,{level:1}).length,worldHash:hash(data),checkpoint:hash(JSON.stringify(tape.at(-1)))})
    if(name==='active'){
      write(join(dir,'snapshot.gz'),z)
      write(join(dir,'state.bin'),js)
      write(join(dir,'snapshot.bin'),data)
    }
    const c=performance.now()
    clone=await cold(d,trial.dt,data,deserialize(js))
    row.coldMs=performance.now()-c
    row.nativeReserialized=hash(clone.world.takeSnapshot())===row.worldHash
    const ids=[...lab.bodies.keys()]
    const sample=()=>{
      const s=lab.snapshot(),copy=clone.snapshot()
      const values=ids.map(id=>lab.inspect(id)),cv=ids.map(id=>clone.inspect(id))
      const result={tick:lab.tick,contacts:s.contacts.length,changes:s.changes.map(c=>c.type),intervals:s.intervals,
        checkpoint:check(s,copy),observations:check(values,cv),save:check(lab.save({design:false}),clone.save({design:false}))}
      row.steps.push(result);keep()
      return result.checkpoint===true&&result.observations===true&&result.save===true
    }
    if(!sample())return
    if(release){releaseInputs(lab);releaseInputs(clone)}
    for(let t=1;t<=following;t++){
      const cmd=release?[]:mutations()
      advance(lab,cmd);advance(clone,cmd)
      if(!sample())return
    }
    row.passed=true
  }catch(e){row.error=e.stack.slice(0,600)}
  finally{
    clone?.dispose();lab.dispose()
    keep()
    console.log(name,row.native,row.gzip,row.js,Math.round(row.coldMs),row.passed?'OK':JSON.stringify(row.error||row.steps.at(-1)).slice(0,500))
  }
}
await probe('active',trial.log,4,9)
await probe('release',trial.log,4,6,true)
await probe('detached',[{tick:0,cmd:{type:'pull',id:'D2',mode:'remove'}},{tick:5,cmd:{type:'pull',id:'D2',mode:'stop'}}],3,8)
await probe('pad',[{tick:0,cmd:{type:'detach',id:'joint-A4-B7'}},{tick:1,cmd:{type:'attach',id:'joint-A4-B7'}}],1,4)
await probe('idle',[],6,6)
report.after=reads();report.drift=Object.keys(report.sha).filter(k=>report.sha[k]!==report.after[k]);keep()
if(report.cases.some(c=>!c.passed))process.exitCode=1
