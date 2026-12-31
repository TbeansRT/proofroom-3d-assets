const {chromium}=require('playwright'),{resolve}=require('path'),{pathToFileURL}=require('url'),fs=require('fs')
const kind=process.argv[2]||'dev',root='work/range/',before=kind==='before'
const debug=fs.readFileSync((before?'work/range-before-button-contact/':root)+'debug.html','utf8')
const file=root+'perf-'+kind+'.html'
const src=debug.replace('window.inspectGame =','window.labScene=world;window.inspectGame =')
 .replace(/function moveColliders\(\w+\) \{/,'$&window.lab={body,world,kit,bank,movement,shellParts,skins,loose,fallMag,get plates(){return plates}};')
 .replace(/requestAnimationFrame\(frame\);/g,'')
fs.writeFileSync(file,src)
;(async()=>{
 const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader']})
 const p=await b.newPage({viewport:{width:1050,height:820},offline:true})
 try{
  p.on('pageerror',e=>console.log(e.message.slice(0,200)))
  await p.goto(pathToFileURL(resolve(file)).href)
  await p.locator('#loading').waitFor({state:'hidden'})
  const runs=[]
  for(const id of [0,1]){
   const data=await p.evaluate(id=>{
    const w=window.labScene
    let result=[],sim=0,plates=0,pose=0,lift=0,transforms=0
    const reset=()=>{
     w.reset(id);w.view(id?'right':'top');w.render()
     const lab=window.lab
     function time(obj,key,record){
      const fn=obj[key].bind(obj)
      obj[key]=(...args)=>{const t=performance.now(),r=fn(...args);record(performance.now()-t);return r}
     }
     time(lab.world,'step',dt=>sim+=dt)
     for(const key of ['limit','carried','counter'])time(lab.plates,key,dt=>plates+=dt)
     time(lab.plates,'lift',dt=>lift+=dt)
     const proto=Object.getPrototypeOf(lab.shellParts[0].c)
     if(!proto.orig){
      proto.orig=proto.setTranslationWrtParent
      proto.setTranslationWrtParent=function(p){window.movements++;return this.orig(p)}
     }
    }
    function measure(name,ticks,action=()=>{}){
     sim=plates=pose=lift=window.movements=0
     const start=performance.now(),times=[]
     for(let j=0;j<ticks;j++){
      const t=performance.now();action(j);w.step();times.push(performance.now()-t)
     }
     const ms=Math.round(performance.now()-start)
     times.sort((a,b)=>a-b)
     const round=x=>+x.toFixed(2)
     result.push({id,name,ticks,ms,sim:Math.round(sim),local:Math.round(plates),lift:Math.round(lift),transforms:window.movements,p95:round(times[Math.floor(ticks*.95)]),worst:round(times.at(-1)),installed:w.installed,loose:window.lab.loose.length,active:w.active,idle:w.idle})
    }
    reset()
    measure('start',240)
    measure('idle',480)
    reset();w.holdMag(false);w.moveMag(0,0)
    measure('hold',240)
    measure('insert',240,j=>w.moveMag(.004*Math.sin(j*.1),.15+.148*Math.sin(j*.09)))
    w.moveMag(0,0)
    measure('settle',100)
    measure('pull',240,j=>w.hold(8,.45+.45*Math.sin(j*.06)))
    w.release(8)
    reset()
    for(let j=0;j<3;j++){
     w.holdMag(true);w.moveMag(1.4+j*.87,1.5)
     measure('mouse'+j,72)
     w.release(1)
     measure('drop'+j,168)
    }
    measure('after',480)
    return result
   },id)
   console.table(data);runs.push(...data)
   fs.writeFileSync(root+'perf-'+kind+'.json',JSON.stringify(runs,null,1))
  }
 }finally{await b.close();fs.unlinkSync(file)}
})().catch(e=>{console.error(e);process.exitCode=1})
