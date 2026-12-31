const fs=require('fs'),path=require('path'),{pathToFileURL}=require('url')
const {chromium}=require(path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'))
const dir=fs.mkdtempSync(path.join(__dirname,'touch-'))
const file=path.join(__dirname,process.argv[2] || 'ff382a26dfe7.html')
process.env.TEMP=process.env.TMP=dir
console.log(dir)
const results=[]
;(async()=>{
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-background-networking','--no-first-run','--enable-unsafe-swiftshader']})
try {
for(const scenario of ['baseline','delay-before-end','delay-after','touchstart','touchmove','touchend']){
 const ctx=await b.newContext({offline:true,serviceWorkers:'block',viewport:{width:320,height:568},hasTouch:true,isMobile:true})
 const p=await ctx.newPage()
 const cd=await ctx.newCDPSession(p),touch=(type,pts=[])=>cd.send('Input.dispatchTouchEvent',{type,touchPoints:pts})
 await p.goto(pathToFileURL(file).href)
 await p.locator('#boot').waitFor({state:'hidden',timeout:6000})
 await p.evaluate(()=>{
   window.log=[]
   for(const e of ['click','pointerdown','pointerup','pointercancel','touchstart','touchend','touchcancel','mousedown','mouseup'])
    document.addEventListener(e,event=>window.log.push([e,event.target.closest('button,canvas')?.id,event.defaultPrevented,Math.round(performance.now())]))
 })
 await p.evaluate(kind=>{if(kind.startsWith('touch'))document.querySelector('#scene').addEventListener(kind,e=>e.preventDefault(),{passive:false})},scenario)
 async function drag(x,y,end='touchEnd'){
  await touch('touchStart',[{x,y}])
  await touch('touchMove',[{x:x+32,y:y-22}])
  if(scenario==='delay-before-end')await p.waitForTimeout(160)
  await touch(end)
  await p.waitForTimeout(115)
 }
 if(['full','noCancel','other'].includes(scenario))await drag(150,278)
 if(['full','cancel','tapAfterCancel','other'].includes(scenario))await drag(150,278,'touchCancel')
 if(['full','noCancel','other'].includes(scenario)){
   await p.evaluate(()=>testing.update({historical:true}))
   await drag(150,278)
   await p.evaluate(()=>testing.update({historical:false}))
 }
 if(scenario==='tapAfterCancel')await p.locator('#xray').tap()
 await drag(150,172)
 if(scenario==='delay-after')await p.waitForTimeout(800)
 const target=scenario==='other'?'#help':'#view'
 await p.locator(target).tap()
 await p.waitForTimeout(160)
 const first=await p.evaluate(()=>document.querySelector('#dialog').open)
 if(!first)await p.locator(target).tap()
 const second=await p.evaluate(()=>document.querySelector('#dialog').open)
 const trace=await p.evaluate(()=>window.log)
 console.log(scenario,first,second)
 results.push({scenario,first,second,trace})
 fs.writeFileSync(path.join(dir,'cases.json'),JSON.stringify({file,results},null,2))
 await ctx.close()
}
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})