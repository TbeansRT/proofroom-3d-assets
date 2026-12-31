const {chromium}=require('playwright'),{resolve}=require('path'),{pathToFileURL}=require('url'),fs=require('fs')
const kind=process.argv[2]||'dev',root='work/range/',before=kind==='before'
const debug=fs.readFileSync((before?'work/range-before-button-contact/':root)+'debug.html','utf8')
const file=root+'swap-'+kind+'.html'
const src=debug.replace('window.inspectGame =','window.labScene=world;window.inspectGame =')
 .replace(/function moveColliders\(\w+\) \{/,'$&window.lab={body,world,kit,bank,movement,shellParts,skins,loose,fallMag,get plates(){return plates}};')
 .replace(/requestAnimationFrame\(frame\);/g,'')
const mouse=process.argv[4]
let changed=src
if(mouse==='spring')changed=changed.replaceAll('2650 * (aimMag.x - m2.x) - 95 * m2.vx','Math.max(-450,Math.min(450,2300*(aimMag.x-m2.x)))-80*m2.vx').replaceAll('2650 * (aimMag.d - m2.d) - 95 * m2.vd','Math.max(-450,Math.min(450,2300*(aimMag.d-m2.d)))-80*m2.vd')
if(mouse==='testccd')changed=changed.replaceAll('setCcdEnabled(true)','setCcdEnabled(false)')
fs.writeFileSync(file,changed.replace(/var floor = -4\.25;/,'var floor = '+(process.argv[3]||-4.25)+';'))
;(async()=>{
 const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader']})
 const p=await b.newPage({viewport:{width:1050,height:820},offline:true})
 try{
  p.on('console',m=>{if(m.text().startsWith('bench '))console.log(m.text())})
  p.on('pageerror',e=>console.log(e.message.slice(0,200)))
  await p.goto(pathToFileURL(resolve(file)).href)
  await p.locator('#loading').waitFor({state:'hidden'})
  const runs=[]
  const data=await p.evaluate(()=>{
   const w=window.labScene
   w.reset(1);w.view('right');w.render()
   const {world,body,loose,movement,shellParts}=window.lab
   let sim=0,local=0,worst=0,total=0,result=[]
   const step=world.step.bind(world)
   world.step=()=>{const t=performance.now();step();sim+=performance.now()-t}
   for(const key of ['limit','lift','carried','press']){
    const obj=window.lab.plates,orig=obj[key]?.bind(obj)
    if(!orig)continue
    obj[key]=(...args)=>{const t=performance.now(),r=orig(...args);local+=performance.now()-t;return r}
   }
   function measure(name,ticks){
    const t0=performance.now()
    sim=local=worst=0
    for(let i=0;i<ticks;i++){
     let t=performance.now();w.step();worst=Math.max(worst,performance.now()-t)
    }
    const duration=performance.now()-t0
    const fmt=x=>+x.toFixed(3)
    const pairs={},arr=[]
    for(const e of loose){
     const b=e.b
     arr.push([fmt(b.translation().y),fmt(b.rotation().w),b.isSleeping()])
     for(let i=0;i<b.numColliders();i++)world.contactPairsWith(b.collider(i),other=>{
      const actor=shellParts.find(s=>s.c===other)
      const key=other.parent()?.handle===body.handle?(actor?.content?'stack':actor?.index??'body'):'floor/loose'
      pairs[key]=(pairs[key]||0)+1
     })
    }
    console.log('bench ',name,ticks,Math.round(duration),Math.round(sim),Math.round(local),fmt(worst),JSON.stringify(arr),JSON.stringify(pairs))
    result.push({name,ticks,ms:Math.round(duration),sim:Math.round(sim),local:Math.round(local),worst:fmt(worst),seat:w.installed?fmt(w.motion.seat):'-',floor:JSON.stringify(arr),pairs:JSON.stringify(pairs)})
   }
   measure('start',720)
   for(let j=0;j<5;j++){
    w.spares=true;w.view(j===3?'section':j===2?'persp':'right');w.render()
    w.holdMag(true);w.moveMag(0,j===3?1.6:1.28);measure('hand'+j,100)
    w.moveMag(0,0)
    for(let i=0;i<3;i++)measure('push'+i,32)
    measure('hold',128)
    w.release(1)
    for(let i=0;i<6;i++)measure('drop'+i,48)
    measure('wait',160)
   }
   return result
  })
  console.log("completed",data.length)
  fs.writeFileSync(root+'swap-'+kind+'.json',JSON.stringify(data))
 }finally{await b.close();fs.unlinkSync(file)}
})().catch(e=>{console.error(e);process.exitCode=1})
