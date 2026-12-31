// End-to-end latency as seen by the page. No worker access or method patching.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {chromium}=require(path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'))
const {pathToFileURL}=require('node:url'),hash=file=>require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const copy=path.resolve(process.argv[2])
const dir=fs.mkdtempSync(path.join(__dirname,'response-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'))
console.log(dir,hash(copy))
process.env.TEMP=process.env.TMP=dir
const report={copy,hash:hash(copy),sessions:{},failures:[]}
const keep=()=>fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2))
function observe(){
  const rows=window.captureUiPerformance={events:[],updates:[],tasks:[],frames:[],progress:[]}
  new PerformanceObserver(list=>{for(const e of list.getEntries())rows.tasks.push([e.startTime,e.duration])}).observe({type:'longtask',buffered:true})
  const loop=t=>{rows.frames.push(t);requestAnimationFrame(loop)}
  requestAnimationFrame(loop)
  document.addEventListener('DOMContentLoaded',()=>{
    const get=id=>document.getElementById(id)
    const watch=(id,fn)=>new MutationObserver(fn).observe(get(id),{attributes:true,childList:true})
    const tick=()=>+get('scrub').value
    watch('boot',()=>rows.progress.push([performance.now(),get('boot').hidden,get('boot').innerText]))
    watch('frame',()=>rows.updates.push([performance.now(),tick()]))
    for(const event of ['pointerdown','click']) document.addEventListener(event,e=>{
      const button=e.target.closest('button')
      if(button)rows.events.push([performance.now(),event,button.id||button.dataset.opt||button.dataset.part,tick()])
    },true)
  })
}
async function run(browser,width,height){
 const touch=width<1000,key=width+'x'+height
 const s=report.sessions[key]={ui:[],errors:[],requests:[]}
 const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,offline:true,serviceWorkers:'block',acceptDownloads:true})
 const page=await ctx.newPage()
 const cd=await ctx.newCDPSession(page)
 await cd.send('Network.enable')
 await cd.send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0})
 await page.addInitScript(observe)
 page.setDefaultTimeout(6000)
 page.on('request',r=>{if(!r.url().startsWith('data:'))s.requests.push(r.url())})
 page.on('pageerror',e=>s.errors.push(e.message.slice(0,250)))
 const el=selector=>page.locator(selector)
 const shot=name=>page.screenshot({path:path.join(dir,key+'-'+name+'.png')})
 const wait=(fn,arg)=>page.waitForFunction(fn,arg,{timeout:90000})
 const twoFrames=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(performance.now())))))
 const hit=async(selector,label,fn)=>{
    await el(selector)[touch?'tap':'click']()
    if(fn)await wait(fn)
    const end=await twoFrames()
    const row=await page.evaluate(()=>window.captureUiPerformance.events.slice(-2))
    const [,event,id,tick]=row.at(-1)
    assert.equal(event,'click')
    s.ui.push({label,tick,id,clickToPaintMs:Math.round(end-row.at(-1)[0]),downToClickMs:Math.round(row.at(-1)[0]-row[0][0])})
 }
 const clock=()=>page.evaluate(()=>performance.now())
 try{
   await page.goto(pathToFileURL(copy).href)
   await el('#boot').waitFor({state:'hidden',timeout:60000})
   s.bootMs=await twoFrames()
   await page.waitForTimeout(200)
   await shot('home')
   s.start=await clock()
   await hit('#pause','开始运行',()=>+document.getElementById('scrub').value>0)
   await wait(()=>+document.getElementById('scrub').value>=30)
   await hit('#record','运行中打开记录',()=>document.getElementById('dialog').open&&document.getElementById('pause').dataset.label==='运行')
   s.pause1=await clock()
   await page.waitForTimeout(110)
   s.record=await page.evaluate(()=>({shown:+document.getElementById('scrub').value,caption:document.querySelector('.frameHeading')?.innerText,stock:document.getElementById('stock').textContent}))
   assert.ok(s.record.caption.includes('第 '+s.record.shown+' 步'))
   await shot('record')
   await hit('#close','关闭记录')
   await hit('#xray','开启透视')
   await hit('#xray','退出透视')
   if(touch)await hit('#parts','打开清册')
   await hit('[data-part="B8"]','切换选件',()=>document.getElementById('partName').textContent.includes('B8'))
   await hit('#readings','打开读数')
   await hit('#close','关闭读数')
   if(touch)await hit('#closeParts','收起清册')
   s.resumeAt=await clock()
   await hit('#pause','继续运行',()=>document.getElementById('pause').dataset.label==='暂停')
   await wait(()=>+document.getElementById('scrub').value>=150)
   await hit('#pause','暂停',()=>document.getElementById('pause').dataset.label==='运行')
   s.paused=await clock()
   s.tick=+await el('#scrub').inputValue()
   await hit('#save','本地保存',()=>document.getElementById('notice').textContent.includes('已保存'))
   await hit('#files','打开存档')
   const ready=page.waitForEvent('download',{timeout:30000})
   await hit('[data-opt="exportFile"]','导出检查帧')
   const d=await ready
   await d.saveAs(path.join(dir,key+'.json'))
   s.exportEnd=await clock()
   const record=JSON.parse(fs.readFileSync(path.join(dir,key+'.json')))
   s.bytes=fs.statSync(path.join(dir,key+'.json')).size
   s.bodies=record.save.checkpoint.parts.length
   assert.equal(record.save.tick,s.tick)
   await hit('#reset','重开',()=>+document.getElementById('scrub').value===0&&document.getElementById('boot').hidden)
   await hit('#files','打开存档')
   await hit('[data-opt="load"]','读取本地档',()=>+document.getElementById('scrub').value>0&&document.getElementById('boot').hidden)
   assert.equal(+await el('#scrub').inputValue(),s.tick)
   await shot('restored')
 }catch(e){report.failures.push([key,e.stack.slice(0,650)]);await shot('failure').catch(()=>{})}
 finally{
   s.raw=await page.evaluate(()=>window.captureUiPerformance)
   const percentile=(arr,p)=>arr.slice().sort((a,b)=>a-b)[Math.floor((arr.length-1)*p)]
   const stat=arr=>({count:arr.length,median:percentile(arr,.5),p95:percentile(arr,.95),max:percentile(arr,1)})
   const gaps=arr=>arr.slice(1).map((t,i)=>Math.round(t-arr[i]))
   const run=s.raw.updates.filter(([t])=>s.resumeAt<=t&&t<=s.paused)
   s.running={updates:stat(gaps(run.map(row=>row[0]))),raf:stat(gaps(s.raw.frames.filter(t=>s.resumeAt<=t&&t<=s.paused))),
    elapsed:s.paused-s.resumeAt,deltaSteps:s.tick-s.record?.shown}
   s.longest=s.raw.tasks.slice().sort((a,b)=>b[1]-a[1]).slice(0,6)
   console.log(key,Math.round(s.bootMs),s.running,s.ui.map(r=>[r.label,r.clickToPaintMs]),report.failures)
   keep()
   await ctx.close()
 }
}
;(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--disable-background-networking','--no-first-run','--enable-unsafe-swiftshader']})
 try{for(const wh of [[1440,900],[320,568]])await run(browser,...wh)}finally{await browser.close()}
 report.after=hash(copy)
 assert.equal(report.after,report.hash);keep()
 if(report.failures.length)process.exitCode=1
})().catch(e=>{console.error(e);process.exitCode=1})
