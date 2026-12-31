const {chromium}=require('playwright'),{resolve}=require('path'),{pathToFileURL}=require('url'),fs=require('fs')
const kind=process.argv[2]||'dev',root='work/range/',before=kind==='before'
const debug=fs.readFileSync((before?'work/range-before-button-contact/':root)+'debug.html','utf8')
const file=root+'pairs-'+kind+'.html'
const src=debug.replace('window.inspectGame =','window.labScene=world;window.inspectGame =')
 .replace(/function moveColliders\(\w+\) \{/,'$&window.lab={body,world,kit,bank,movement,shellParts,skins,loose,fallMag,get plates(){return plates}};')
 .replace(/requestAnimationFrame\(frame\);/g,'')
fs.writeFileSync(file,src
 .replace('let unchanged = true;', 'window.susp={joints,steady};let unchanged=true;')
 .replace('function sweep(a2, b2, from, to) {',`function sweep(a,b,from,to){
  if(!window.totals)return timedSweep(a,b,from,to)
  const start=performance.now(),hit=timedSweep(a,b,from,to),key=[a.data.indices.length,b.index??b.data.indices.length,from.q.equals(to.q)?'T':'R'].join('-');
  const counter=window.totals[key]??={ms:0,n:0,hits:0}
  counter.ms+=performance.now()-start;counter.n++;counter.hits+=hit?1:0;
  return hit
 }
 function timedSweep(a2,b2,from,to) {`))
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
    reset()
    for(let i=0;i<760;i++)w.step()
    const inactive={sleep:window.lab.body.isSleeping(),stationary:window.susp.steady,idle:w.idle}
    const first=window.susp.joints.map(q=>[q.x,q.v])
    w.step()
    inactive.diff=window.susp.joints.map((q,i)=>[q.x-first[i][0],q.v-first[i][1]]).filter(([x,v])=>x||v)
    reset();w.holdMag(false)
    for(let i=0;i<160;i++)w.step()
    window.totals={}
    for(let j=0;j<340;j++){
     w.moveMag(.004*Math.sin(j*.1),.15+.148*Math.sin(j*.09))
     w.step()
    }
    return {inactive,top:Object.entries(window.totals).sort((a,b)=>b[1].ms-a[1].ms).slice(0,12)}
   },id)
   console.log(JSON.stringify(data))
  }
 }finally{await b.close();fs.unlinkSync(file)}
})().catch(e=>{console.error(e);process.exitCode=1})
