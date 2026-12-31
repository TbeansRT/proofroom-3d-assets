import {createLab,restoreLab} from '../../../engine.mjs'
import {createTape,capture,saveLocal,loadLocal,restoreSession} from '../../../studio/session.mjs'
import {prepareCache,commitCache,restoreCache} from '../../../studio/cache.mjs'

const same=(a,b)=>Object.is(a,b)||!!(a&&b&&typeof a==='object'&&typeof b==='object'&&
  Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&same(a[k],b[k])))
const sample=lab=>({frame:lab.snapshot(),parts:[...lab.bodies.keys()].map(id=>lab.inspect(id)),save:lab.save({design:false})})
const source=document.getElementById('archive')
globalThis.studioBuild=source.dataset.build
const raw=Uint8Array.from(atob(source.textContent),c=>c.charCodeAt(0))
const entry=await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
const p=[0,0,0]
const rig={version:1,id:'two',name:'双块',revision:3,selected:'A',gravity:p,
  parts:[{id:'A',p:[-.45,0,0],shape:{type:'box',size:[.06,.05,.05]},mass:.4},
    {id:'B',p:[.45,0,0],shape:{type:'ball',radius:.02},mass:.36}],
  stores:[{id:'蓄能',source:'双块试验',a:'A',b:'B',pa:p,pb:p,energy:.001,duration:.04}],
  controls:[{id:'推力',body:'A',type:'force',vector:[0,1,0]}]}
async function test(game=false){
  const report={game,ok:[],rows:[]}
  const check=(ok,msg)=>{if(!ok)throw Error(msg);report.ok.push(msg)}
  const design=game?entry.save.design:rig,hash=game?entry.hash:'test',selected=design.selected
  let lab,base,got
  try{
    lab=await createLab(design)
    const tape=createTape(lab)
    tape.push(lab.snapshot())
    const nmax=game==='pulse'?63:61
    for(let i=0;i<nmax;i++){
      if(game==='pulse'){
        if(i===59)lab.command({type:'control',id:'press',key:'space',on:true})
      }else if(game){
        for(const r of entry.save.log)if(r.tick===i)lab.command(r.cmd)
        if(i===59)lab.command({type:'pull',id:'D2',mode:'remove'})
      }else{
        if(i===52)lab.command({type:'activate',id:'蓄能'})
        if(i===58){
          lab.command({type:'control',id:'推力',key:'pointer',on:true})
          lab.command({type:'grab',key:1,id:'B',point:p,target:[.454,0,0]})
        }
      }
      lab.step();tape.push(lab.snapshot())
      if(i===58)check(!prepareCache(lab,tape,capture(lab,tape,{hash,selected})),'短档跳过')
    }
    if(!game)lab.command({type:'control',id:'推力',key:'key',on:true})
    report.before={tick:lab.tick,tool:lab.tool?.id,pending:lab.pending.length,contacts:lab.contacts.length}
    if(game==='pulse'){
      report.before.pulses=[...lab.pulses]
      check(lab.pulses.size>0,'原试验接触冲量累计中')
    }
    const local=capture(lab,tape,{hash,selected})
    const previous=capture(lab,tape,{hash,selected,tick:60})
    check(!prepareCache(lab,tape,previous),'过去帧不缓存终点')
    check(!prepareCache(lab,tape,capture(lab,tape,{hash,selected,full:true})),'导出不带缓存')
    const key=prepareCache(lab,tape,local)
    check(!!key,'已准备')
    saveLocal(local)
    commitCache(key)
    const archive=loadLocal(design.id)
    const progress=[]
    got=await restoreSession(archive,{design,hash,restoreLab,restoreCache,progress:(t,n)=>progress.push([t,n])})
    report.progress=progress
    check(progress.length===0,'命中缓存不显示重放')
    base=await restoreSession(archive,{design,hash,restoreLab})
    check(same(got.tape.info(),base.tape.info()),'事件与时间索引一致')
    let n=0
    for(let i=0;i<=nmax;i++)if(same(got.tape.at(i),base.tape.at(i)))n++
    report.identical=n
    check(n===nmax+1,'所有保留帧逐值一致')
    if(game==='pulse')check(same([...got.lab.pulses],report.before.pulses),'跨步累计的每项接触读数完全一致')
    for(let i=0;i<=6;i++){
      if(i){got.lab.step();base.lab.step()}
      const a=sample(got.lab),b=sample(base.lab)
      report.rows.push({tick:a.frame.tick,contacts:a.frame.contacts.length,pulses:[...got.lab.pulses],frame:same(a.frame,b.frame),parts:same(a.parts,b.parts),save:same(a.save,b.save)})
    }
    check(report.rows.every(r=>r.frame&&r.parts&&r.save),'输入释放与 6 个续步逐件一致')
    check(!await restoreCache(previous,design),'较早档案无法误命中')
    globalThis.studioBuild='another'
    check(!await restoreCache(archive,design),'更换构建不能命中')
    globalThis.studioBuild=source.dataset.build
    if(!game){
      // Private fault injection at the browser storage edge. No change to the lab.
      const real=indexedDB
      const blocked=()=>{const o={};queueMicrotask(()=>o.onblocked());return o}
      try{
        for(const open of [blocked,()=>{throw new DOMException('blocked','SecurityError')}]){
          Object.defineProperty(window,'indexedDB',{value:{open},configurable:true})
          const mismatch=await restoreSession(archive,{design,hash,restoreLab,restoreCache})
          check(same(mismatch.lab.snapshot(),base.tape.at(61)),'存储禁用或阻塞时重放检查帧')
          mismatch.lab.dispose()
        }
      }finally{Object.defineProperty(window,'indexedDB',{value:real,configurable:true})}
      for(let t=lab.tick;t<2880;t++){lab.step();tape.push(lab.snapshot())}
      check(!prepareCache(lab,tape,capture(lab,tape,{hash,selected})),'2880 步保留原重放')
    }
  }catch(e){report.error=e.stack.slice(0,500)}
  finally{lab?.dispose();base?.lab.dispose();got?.lab.dispose()}
  return report
}
window.guards=test
