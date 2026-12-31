const {chromium}=require('playwright'),fs=require('node:fs'),{pathToFileURL}=require('node:url'),{resolve}=require('node:path')
const name=process.argv[2]||'dev',root='work/range/',file=root+'frames-'+name+'.html'
const html=fs.readFileSync((name==='before'?'work/range-before-button-contact/':root)+'debug.html','utf8')
const src=html.replace('window.inspectGame =','window.labScene=world;window.inspectGame =')
 .replace(/requestAnimationFrame\(frame\);/g,'')
 .replace(/function closeup\(\w+, \w+\) \{/,'$&window.labRender=renderer; if(window.nodetail)return;')
fs.writeFileSync(file,src)
;(async()=>{
 const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader']})
 try{
  const p=await b.newPage({viewport:{width:1280,height:920},offline:true})
  p.on('pageerror',e=>console.log(e.message.slice(0,200)))
  await p.goto(pathToFileURL(resolve(file)).href)
  await p.locator('#loading').waitFor({state:'hidden'})
  const data=await p.evaluate(async()=>{
   const w=window.labScene,r=window.labRender,rows=[]
   const next=()=>new Promise(res=>requestAnimationFrame(res))
   const renderer=r.getContext().getParameter(r.getContext().getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
   for(const mode of ['drag','view','noDetail','noShadows']){
    let t=performance.now(),times=[],durations=[],calls=0,tris=0
    window.nodetail=mode==='noDetail'
    r.shadowMap.enabled=mode!=='noShadows'
    r.info.autoReset=false
    w.reset(0);w.view('top');w.focus=1;w.render()
    w.holdMag(false);w.moveMag(0,0)
    for(let i=0;i<20;i++){
     await next()
     r.info.reset()
     const start=performance.now()
     if(mode==='drag'){
      w.moveMag(.003*Math.sin(i),.15+.14*Math.sin(i*.8))
      for(let k=0;k<4;k++)w.step()
     }else w.framing.orbit(4,2)
     w.render()
     if(i>=4){
      times.push(start-t);durations.push(performance.now()-start)
      calls+=r.info.render.calls;tris+=r.info.render.triangles
     }
     t=start
    }
    const mean=arr=>+(arr.reduce((a,b)=>a+b)/arr.length).toFixed(2)
    rows.push({mode,calls:calls/times.length,tris:Math.round(tris/times.length),wall:mean(times),cpu:mean(durations)})
   }
   return {renderer,rows}
  })
  console.log(data)
  fs.writeFileSync(root+'frames-'+name+'.json',JSON.stringify(data))
 }finally{await b.close();fs.unlinkSync(file)}
})().catch(e=>{console.error(e);process.exitCode=1})
