// Offline worker probe. Observe only the messages sent by the deployed worker.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict'),{createHash}=require('node:crypto'),{pathToFileURL}=require('node:url')
const {chromium}=require(path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'))
const mech=path.resolve(__dirname,'../../..'),dir=fs.mkdtempSync(path.join(__dirname,'worker-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'))
const out=s=>path.join(dir,s),sha=x=>createHash('sha256').update(x).digest('hex')
console.log(dir)
process.env.TEMP=process.env.TMP=dir
const files=['studio/worker.mjs','studio/session.mjs','engine.mjs']
const source=()=>Object.fromEntries(files.map(f=>[f,sha(fs.readFileSync(path.join(mech,f)))]))
const report={source:source(),requests:[],errors:[]}
const script=cp.execFileSync(path.join(mech,'../build/esbuild.exe'),['studio/worker.mjs','--bundle','--format=iife','--minify','--target=chrome116','--charset=utf8','--define:__DEV__=false'],{cwd:mech,encoding:'utf8',windowsHide:true,maxBuffer:20e6})
report.worker=sha(script)
fs.writeFileSync(out('origin.html'),'<!doctype html><meta charset="utf-8"><script type="text/plain" id="code">'+script.replace(/<\/script/gi,'<\\/script')+'</script>')
const zero=[0,0,0]
const design={version:1,id:'worker-test',name:'双块试验',revision:3,selected:'A',gravity:zero,
  parts:[{id:'A',p:[-.45,0,0],shape:{type:'box',size:[.06,.05,.05]},mass:.4},
    {id:'B',p:[.45,0,0],shape:{type:'ball',radius:.02},mass:.36}],
  stores:[{id:'蓄能',source:'双块试验',a:'A',b:'B',pa:zero,pb:zero,energy:.001,duration:.04}],
  controls:[{id:'推力',body:'A',type:'force',vector:[0,1,0]}]}
const hash=sha(JSON.stringify(design))
async function probe({design,hash}){
 const url=URL.createObjectURL(new Blob([document.getElementById('code').textContent],{type:'text/javascript'}))
 const worker=new Worker(url)
 const notes=[],progress=[],checks=[]
 let response
 worker.onmessage=({data})=>{
   if(data.type==='note')notes.push(data.message)
   if(data.type==='progress')progress.push([data.tick,data.total])
   if(data.type==='error'&&response?.type!=='error')response?.fail(new Error(data.message))
   else if(response?.type===data.type)response.done(data)
 }
 worker.onerror=e=>response?.fail(new Error(e.message))
 const post=(type,data={})=>worker.postMessage({type,...data})
 const ask=(type,data={},wanted='frame')=>new Promise((resolve,reject)=>{
   const timeout=setTimeout(()=>reject(new Error('Timeout '+type)),18000)
   response={type:wanted,done:val=>{clearTimeout(timeout);resolve(val)},fail:e=>{clearTimeout(timeout);reject(e)}}
   post(type,data)
 })
 const record=async(full=false)=>(await ask('capture',{full},'record')).entry
 const command=cmd=>post('command',{command:cmd})
 const eq=(a,b,name)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw new Error(name);checks.push(name)}
 try{
   const initial=await ask('open',{design,hash})
   eq(initial.frame.tick,0,'第零步')
   const control={type:'control',id:'推力',key:'space',on:true}
   const hand={type:'grab',id:'B',key:22,point:[0,0,0],target:[.454,0,0]}
   command(control)
   command(hand)
   const press=await record()
   eq(press.save.pending,[control,hand],'未步进存档含两个输入')
   await ask('restore',{entry:press})
   const waiting=await record()
   eq(waiting.save.pending.slice(2),[{type:'letGo',key:22},{...control,on:false}],'读档松开两个来源')
   post('release');post('release')
   eq((await record()).save.pending,waiting.save.pending,'丢焦重复清理无叠加')
   eq((await ask('step')).frame.energy.kinetic,0,'按压未步进恢复无额外动能')
   command(control);command(hand)
   const active=await ask('step')
   eq(active.frame.hands.length,1,'抓取生效')
   const held=await record(true)
   post('release')
   const next=await ask('step')
   await ask('restore',{entry:held})
   eq((await ask('step')).frame,next.frame,'运行中抓取重载后首步一致')
   command({type:'activate',id:'蓄能'})
   const hit=await ask('step')
   eq(hit.frame.stores[0].releases,1,'首次激活')
   const after=await ask('step')
   let last=after
   for(let t=after.frame.tick+1;t<=3004;t++)last=await ask('step')
   const baseline=await record()
   eq(baseline.save.tick,3004,'长记录最后步')
   eq((await ask('seek',{value:hit.frame.tick-1})).frame,next.frame,'激活前真帧')
   eq((await ask('seek',{value:hit.frame.tick})).frame,hit.frame,'激活真帧')
   const branch=await record(true)
   eq(branch.save.checkpoint,hit.frame,'历史导出的检查帧')
   eq((await ask('seek',{value:hit.frame.tick+1})).frame,after.frame,'激活后真帧')
   const missing=await ask('seek',{value:105})
   eq(missing.frame.tick,125,'缺帧前进到真实记录')
   eq((await ask('live')).frame,last.frame,'回到当前状态')
   await ask('seek',{value:hit.frame.tick})
   eq((await ask('branch')).frame,hit.frame,'从历史分支')
   eq((await ask('step')).frame,after.frame,'分支后首步')
   eq((await ask('restore',{entry:baseline})).frame,last.frame,'长记录重载')
   const wrong=structuredClone(branch)
   wrong.save.checkpoint.parts[0].v[0]+=1
   const denied=await ask('restore',{entry:wrong},'error')
   eq(denied.active,true,'拒绝伪造检查帧')
   eq((await record()).save.checkpoint,last.frame,'读档失败保护现有试验')
   const other={...design,id:'slotB',name:'第二测试状态'}
   await ask('open',{design:other,hash:'slotB'})
   command(control);command(hand)
   const beforeSwitch=await ask('step')
   const bookmark=await record()
   const back=await ask('open',{design,hash})
   eq(back.frame,last.frame,'切回原款仍是 3004 步终点')
   const switched=await ask('open',{design:other,hash:'slotB'})
   eq(switched.frame,beforeSwitch.frame,'切回第二款仍是实体握持检查帧')
   eq((await record()).save.pending,[{type:'letGo',key:22},{...control,on:false}],'切款释放按压与抓取各一次')
   const continued=await ask('step')
   const stale={...branch,save:{...branch.save,checkpoint:{...branch.save.checkpoint,time:-1}}}
   const refusal=await ask('open',{design,hash,entry:stale},'error')
   eq(refusal.active,true,'新款读档失败保留当前世界')
   eq((await record()).save.checkpoint,continued.frame,'切换失败仍在原现场')
   await ask('restore',{entry:bookmark})
   eq((await ask('step')).frame,continued.frame,'切换后松手首步与独立重载一致')
   return {checks,notes,progress,events:last.info.events,baseline,branch,errorRejected:denied.message}
 }catch(e){return {checks,notes,progress,error:e.stack}}
 finally{worker.terminate();URL.revokeObjectURL(url)}
}
;(async()=>{
 const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-background-networking','--no-first-run']})
 try{
  const ctx=await b.newContext({offline:true,serviceWorkers:'block'})
  const p=await ctx.newPage()
  p.on('request',r=>report.requests.push(r.url()))
  p.on('pageerror',e=>report.errors.push(e.message))
  await p.goto(pathToFileURL(out('origin.html')).href)
  report.workerCase=await p.evaluate(probe,{design,hash})
  report.after=source()
  fs.writeFileSync(out('report.json'),JSON.stringify(report,null,2))
  console.log(report.workerCase.checks.length,report.workerCase.notes,report.workerCase.error)
  assert.equal(report.workerCase.error,undefined)
  assert.deepEqual(report.errors,[])
  assert.deepEqual(report.source,report.after)
  assert.ok(report.requests.every(x=>x.startsWith('file:')||x.startsWith('blob:')))
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
