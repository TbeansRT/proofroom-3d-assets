// Black-box file:// run. Only public controls, DOM, and the user's own exported records.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url')
const {chromium}=require(path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'))
const sha=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const digest=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex')
const source=path.resolve(process.argv[2]||path.join(__dirname,'../studio.html')), hash=sha(source)
const copy=path.join(__dirname,'release-'+hash.slice(0,14)+'.html')
if(!fs.existsSync(copy)) fs.copyFileSync(source,copy,fs.constants.COPYFILE_EXCL)
assert.equal(sha(copy),hash)
const dir=fs.mkdtempSync(path.join(__dirname,'offline-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'))
console.log(dir,hash)
process.env.TEMP=process.env.TMP=dir
const out=file=>path.join(dir,file)
const cases={desk:[1440,900],touch:[390,844],small:[320,568],wide:[720,360],space:[1440,900],mouse:[1440,900],idle:[1440,900]}
const wanted=process.argv.slice(3).filter(k=>!k.startsWith('--'))
const report={source,copy,hash,script:sha(__filename),sessions:{},failures:[]}
const save=()=>fs.writeFileSync(out('report.json'),JSON.stringify(report,null,2))
async function run(browser,key){
 const [width,height]=cases[key],touch=!['desk','mouse','space','idle'].includes(key)
 const s=report.sessions[key]={width,height,touch,requests:[],errors:[],warnings:[],dialogs:[],checks:[],steps:[],images:[],records:[]}
 const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,hasTouch:touch,isMobile:touch,acceptDownloads:true,offline:true,serviceWorkers:'block'})
 await ctx.route(/^(https?|wss?):\/\//i,r=>r.abort('internetdisconnected'))
 const page=await ctx.newPage()
 page.setDefaultTimeout(7000)
 page.on('request',r=>{if(!r.url().startsWith('data:'))s.requests.push(r.url())})
 page.on('pageerror',e=>s.errors.push(e.message.slice(0,500)))
 page.on('console',m=>{if(m.type()==='error')s.errors.push(m.text().slice(0,500));if(m.type()==='warning')s.warnings.push(m.text().slice(0,500))})
 page.on('dialog',async d=>{s.dialogs.push(d.message());await d.accept()})
 const cd=await ctx.newCDPSession(page)
 await cd.send('Network.enable')
 await cd.send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0})
 const el=selector=>page.locator(selector)
 const hit=sel=>el(sel)[touch?'tap':'click']()
 const txt=sel=>el(sel).innerText()
 const wait=async(fn,arg,timeout=16000)=>page.waitForFunction(fn,arg,{timeout})
 const shot=async name=>{const file=key+'-'+name+'.png';await page.screenshot({path:out(file)});s.images.push(file)}
 const tick=async()=>Number(await el('#scrub').inputValue())
 const entered=n=>wait(n=>+document.getElementById('scrub').value===n,n,24000)
 const settled=async()=>{await el('#boot').waitFor({state:'hidden',timeout:40000});await page.waitForTimeout(100)}
 const menu=async()=>{if(!await el('#inspector').isVisible())await hit('#parts')}
 const leave=async()=>{if(touch && await el('#inspector').isVisible())await hit('#closeParts')}
 const passed=name=>{s.checks.push(name);save();console.log(key,name)}
 const check=(ok,name)=>{if(ok)passed(name);else{report.failures.push([key,name]);save();console.log(key,'FAIL',name)}}
 const state=async name=>{
   const snapshot=await page.evaluate(()=>{
     const v=id=>document.getElementById(id)
     return {label:v('pause').dataset.label,tick:+v('scrub').value,max:+v('scrub').max,model:v('model').textContent,
       selected:v('partName').textContent,status:v('status').textContent,hint:v('hint').textContent,assembled:v('assembled').textContent,
       counts:v('counts').innerText,traction:v('tractionName').textContent,note:v('notice').hidden?'':v('notice').textContent}
   })
   s.steps.push({name,...snapshot});save();return snapshot
 }
 const layout=async name=>{
   const result=await page.evaluate(()=>{
     const errors=[]
     const elements=document.querySelectorAll('header button,#surface button,aside button:not([data-part]),footer button,input,select')
     const drawer=document.querySelector('aside.open')
     for(const el of elements){
       if(!el.checkVisibility()||getComputedStyle(el).visibility==='hidden')continue
       if(drawer && !el.closest('aside'))continue
       const r=el.getBoundingClientRect()
       if(r.left<-.05||r.top<-.05||r.right>innerWidth+.05||r.bottom>innerHeight+.05)errors.push(el.id+' 超出视口')
       if(!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))errors.push(el.id+' 中心被挡')
       if(el.matches('button')&&el.scrollWidth>el.clientWidth+1)errors.push(el.id+' 文案超宽')
     }
     if(document.documentElement.scrollWidth>innerWidth)errors.push('水平溢出')
     if(document.body.innerText.includes('·'))errors.push('文字包含中点')
     const c=document.getElementById('scene').getBoundingClientRect()
     const scrub=document.getElementById('scrub').getBoundingClientRect()
     return {errors,canvas:[c.x,c.y,c.width,c.height],slider:[scrub.x,scrub.width]}
   })
   s[name]=result
   check(!result.errors.length,name+' 触点和文字')
   return result
 }
 const select=async id=>{
   await menu();await el('#search').fill(id.toLowerCase())
   await hit('[data-part="'+id+'"]')
   await wait(id=>document.getElementById('partName').textContent.startsWith(id+' '),id)
   await el('#search').fill('')
 }
 const pause=async()=>{
   if(await el('#pause').getAttribute('data-label')==='暂停')await hit('#pause')
   await wait(()=>document.getElementById('pause').dataset.label==='运行')
 }
 const step=async()=>{
   const n=await tick()
   await hit('#step');await entered(n+1)
   return n+1
 }
 const openFile=async id=>{await hit('#files');await hit('[data-opt="'+id+'"]')}
 const restore=async n=>{await openFile('load');await entered(n);await settled()}
 const exportFile=async (name,retain=true)=>{
   await hit('#files')
   const ready=page.waitForEvent('download',{timeout:40000})
   await hit('[data-opt="exportFile"]')
   const download=await ready
   const file=out(key+'-'+name+'.json')
   const stream=await download.createReadStream()
   const chunks=[]
   for await(const part of stream)chunks.push(part)
   const content=Buffer.concat(chunks)
   const entry=JSON.parse(content.toString('utf8'))
   const {save}=entry,frame=save.checkpoint
   if(retain)fs.writeFileSync(file,content)
   else fs.writeFileSync(file,JSON.stringify(frame))
   const row={file:path.basename(file),archive:retain,bytes:content.length,sha:createHash('sha256').update(content).digest('hex'),name:download.suggestedFilename(),
    model:entry.id,selected:entry.selected,designHash:entry.hash,tick:save.tick,parts:save.design.parts.length,
    checkpoint:digest(frame),tool:frame.tool,held:frame.held,hands:frame.hands.length,commands:save.log,pending:save.pending,
    contacts:frame.contacts?.length,active:frame.stores?.filter(c=>c.releases).length,remaining:frame.energy?.remaining}
   s.records.push(row)
   return row
 }
 const importFile=async (file,n)=>{
   await hit('#files')
   const ready=page.waitForEvent('filechooser')
   await hit('[data-opt="importFile"]')
   await (await ready).setFiles(out(file))
   await entered(n);await settled()
 }
 try{
   await page.goto(pathToFileURL(copy).href)
   await settled()
   await page.waitForTimeout(700)
   const start=await state('initial')
   await shot('home')
   const layout0=await layout('initialLayout')
   check(start.label==='运行'&&start.tick===0,'初始暂停')
   check(/STEN|斯登/i.test(start.model)&&/35\s*\/\s*35/.test(start.assembled),'斯登清册满数')
   check(await page.evaluate(()=>!window.testBench && !window.studioDebug),'未开放通用调试入口')
   check(await el('[data-part]').count()===35,'35 个真实清册条目')
   if(process.argv.includes('--cycle')){
     report.cycleScript=sha(require.resolve('./cycle.cjs'))
     await require('./cycle.cjs')({page,key,cd,touch,out,s,hit,txt,wait,shot,tick,entered,settled,layout,step,pause,state,openFile,exportFile,el,check,save,select,leave,menu})
     return
   }
   if(process.argv.includes('--switch')){
     report.switchScript=sha(require.resolve('./switch.cjs'))
     await require('./switch.cjs')({page,key,cd,touch,out,s,hit,txt,wait,shot,tick,entered,settled,layout,step,pause,state,restore,exportFile,el,check,save,select,leave})
     return
   }
   if(process.argv.includes('--cache')){
     report.cacheScript=sha(require.resolve('./recovery.cjs'))
     await require('./recovery.cjs')({page,key,out,s,hit,txt,wait,shot,tick,entered,settled,layout,step,pause,restore,exportFile,el,check,save})
     return
   }
   if(process.argv.includes('--pads')){
     report.padsScript=sha(require.resolve('./pads.cjs'))
     await require('./pads.cjs')({page,key,out,s,hit,txt,wait,shot,tick,entered,settled,layout,step,restore,exportFile,el,check,save})
     return
   }
   if(process.argv.includes('--inventory')){
     report.inventoryScript=sha(require.resolve('./inventory.cjs'))
     await require('./inventory.cjs')({page,cd,key,touch,out,s,hit,txt,wait,shot,tick,entered,settled,menu,leave,state,layout,select,pause,step,openFile,restore,exportFile,importFile,el,check,save})
     return
   }
   await hit('#library');await shot('library')
   check((await txt('#body')).includes('35 件'),'枪库件数')
   await hit('#body [data-opt="C049"]');await settled()
   await hit('#xray');await page.waitForTimeout(230);await shot('xray')
   check(await el('#xray').getAttribute('aria-pressed')==='true','透视可用')
   await hit('#xray')
   await select('A3');await layout('drawerLayout');await shot('parts')
   check(await el('#fit').isEnabled()&&await el('#remove').isEnabled(),'接触件允许双向操作')
   await select('A2')
   await hit('#readings');await shot('readings')
   s.readings=await txt('#body')
   check(['质量','速度','角速度','动能','法向冲量','干涉','位移','平移 X','旋转 Z'].every(n=>s.readings.includes(n))&&!/NaN|undefined|Infinity|·/.test(s.readings),'选件真实读数与六轴')
   await hit('#close');await hit('#focus');await page.waitForTimeout(150);await shot('focus')
   await menu();await hit('#isolate');await page.waitForTimeout(150);await shot('isolate')
   check(await el('#isolate').getAttribute('aria-pressed')==='true','仅看此件')
   await menu();await hit('#isolate')
   await hit('#view');await hit('[data-opt="home"]')
   check(await tick()===0,'观察不推进时间')
   if(process.argv.includes('--first-screen'))return
   if(process.argv.includes('--slots')){
     const second='slotB'
     const choose=async id=>{
       await hit('#library');await shot('slots-to-'+id)
       await hit('#body [data-opt="'+id+'"]')
       await wait(other=>document.getElementById('model').textContent.includes('第二存档')===other,id===second)
       await entered(0);await settled()
     }
     const saveProgress=async()=>{
       const n=await tick()
       await hit('#save')
       await wait(n=>document.getElementById('notice').textContent==='已保存第 '+n+' 步',n)
     }
     await select('D2');await hit('#remove')
     await wait(()=>+document.getElementById('scrub').value>=32)
     await pause();await saveProgress()
     const a=await exportFile('slot-a')
     await step()
     const lib=await el('#library').boundingBox()
     await openFile('load')
     await el('#boot').waitFor({state:'visible'})
     const center=[lib.x+lib.width/2,lib.y+lib.height/2]
     if(touch)await page.touchscreen.tap(...center)
     else await page.mouse.click(...center)
     s.clickedDuringLoad=await el('#boot').isVisible()
     await shot('slots-loading')
     await entered(a.tick);await settled()
     check(s.clickedDuringLoad && !await el('#dialog').isVisible(),'读档期间点击型号入口不会切换')
     const current=await exportFile('slot-restored',false)
     check(current.checkpoint===a.checkpoint&&current.selected===a.selected,'本次恢复与原检查帧相同')
     await choose(second);await state('second')
     await openFile('load')
     await wait(()=>document.getElementById('notice').textContent.includes('还没有保存'))
     check(await tick()===0,'新槽不能载入其他型号的进度')
     await select('B8');await leave();await step()
     await saveProgress()
     const b=await exportFile('slot-b',false)
     check(a.model!==b.model&&a.designHash!==b.designHash,'两份记录使用不同的型号和内容哈希')
     await choose('C049')
     s.afterChoose=await state('first-back')
     await restore(a.tick)
     const reA=await exportFile('slot-returned',false)
     check(a.checkpoint===reA.checkpoint&&a.selected===reA.selected,'切换并另存后原进度保持完整')
     await choose(second)
     await restore(b.tick)
     const reB=await exportFile('slot-b-returned',false)
     check(b.checkpoint===reB.checkpoint&&b.selected===reB.selected,'第二进度可独立读取')
     await importFile(a.file,a.tick)
     const cross=await exportFile('slot-cross',false)
     check(cross.model===a.model&&cross.checkpoint===a.checkpoint,'跨型号导入切回匹配的模型和原进度')
     await shot('slots-cross')
     await page.reload();await settled();await restore(a.tick)
     const afterReload=await exportFile('slot-reopened',false)
     check(afterReload.checkpoint===a.checkpoint&&afterReload.selected===a.selected,'重载网页后原进度保持完整')
     return
   }
   if(process.argv.includes('--bench')){
     const part=process.env.UI_PART||'D2'
     await select(part);await shot('bench-part')
     const at=Date.now()
     await hit('#remove')
     await wait(()=>+document.getElementById('scrub').value>0)
     await state('bench-start');await shot('bench-start')
     await wait(()=>document.getElementById('stop').parentElement.hidden,undefined,150000)
     const released=await state('bench-released')
     await shot('bench-released')
     // At 180 ticks D2 is bouncing. Keep that observation separately, then
     // let the default physics run for a full 2.5 simulated seconds.
     await wait(n=>+document.getElementById('scrub').value>=n+180,released.tick,150000)
     await shot('bench-bounce')
     await wait(n=>+document.getElementById('scrub').value>=n+600,released.tick,150000)
     await pause()
     s.benchMilliseconds=Date.now()-at
     await state('bench-paused');await shot('bench-paused')
     const rest=await exportFile('bench-rest',false)
     const frame=JSON.parse(fs.readFileSync(out(rest.file)))
     s.bench={part,body:frame.parts.find(p=>p.id===part),table:frame.parts.find(p=>p.id==='table'),
       supports:frame.contacts.filter(c=>[c.a,c.b].includes(part)&&[c.a,c.b].includes('table')),
       links:frame.links.filter(id=>id.split('-').includes(part))}
     check(!s.bench.links.length&&!frame.tool&&rest.selected===part,'牵引结束后已脱开真实连接')
     check(s.bench.supports.some(c=>c.normalImpulse>0),'散件落在台面并受力')
     await menu();await hit('#readings');await shot('bench-readings')
     s.bench.readings=await txt('#body')
     await hit('#close');await hit('#focus');await page.waitForTimeout(180);await shot('bench-focused')
     check(rest.tick===await tick(),'聚焦保持暂停的原始帧')
     if(process.argv.includes('--bench-pick')){
       const box=await el('#scene').boundingBox()
       const x=box.x+box.width*.4,y=box.y+box.height*.5
       if(touch)await cd.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]})
       else {await page.mouse.move(x,y);await page.mouse.down()}
       await wait(n=>+document.getElementById('scrub').value>n,rest.tick)
       if(touch)await cd.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+10,y:y-18}]})
       else await page.mouse.move(x+10,y-18)
       await wait(n=>+document.getElementById('scrub').value>n+2,rest.tick)
       if(touch)await cd.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
       else await page.mouse.up()
       await pause();await step()
       const moved=await exportFile('bench-picked',false)
       const inputs=moved.commands.filter(e=>e.tick>=rest.tick).map(e=>e.cmd)
       const grip=inputs.find(e=>e.type==='grab')
       check(grip?.id===part&&inputs.some(e=>e.type==='move'&&e.key===grip?.key),'聚焦后画布拾取并移动目标散件')
       check(!moved.hands&&inputs.filter(e=>e.type==='letGo'&&e.key===grip?.key).length===1,'松手只撤销一次且无残留')
       await shot('bench-picked')
     }
     await hit('#view');await hit('[data-opt="home"]');await page.waitForTimeout(200);await shot('bench-home')
     return
   }
   if(process.argv.includes('--gestures')){
     const initial=await state('beforeGesture')
     const b=await el('#scene').boundingBox()
     const x=b.x+b.width*.466,y=b.y+b.height*.511
     if(touch)await cd.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]})
     else {await page.mouse.move(x,y);await page.mouse.down()}
     await wait(()=>document.getElementById('pause').dataset.label==='暂停')
     await wait(n=>+document.getElementById('scrub').value>n,initial.tick)
     const dx=Math.round(b.width*.04),dy=Math.round(b.height*.04)
     if(touch)await cd.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx,y:y-dy}]})
     else await page.mouse.move(x+dx,y-dy,{steps:3})
     await page.waitForTimeout(75)
     if(touch)await cd.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
     else await page.mouse.up()
     await pause()
     await step()
     await shot('drag')
     const gesture=await exportFile('gesture',false)
     const inputs=gesture.commands.map(e=>e.cmd), grab=inputs.find(c=>c.type==='grab')
     const release=inputs.filter(c=>c.type==='letGo')
     check(grab?.id===gesture.selected&&Number.isFinite(grab?.point?.[0]),'画布选择对应实际抓点')
     check(inputs.some(e=>e.type==='move'&&e.key===grab?.key),'移动指针改变工具目标')
     check(gesture.hands===0&&release.length===1&&release[0].key===grab?.key,'松手后实际抓点已撤销')
     await select(gesture.selected);await hit('#readings');await shot('drag-readings')
     s.moved=await txt('#body')
     check(!/NaN|undefined|Infinity|·/.test(s.moved),'运动后诊断有效')
     await hit('#close');await leave()
     await hit('#reset');await entered(0);await settled()
     const beforeWear=await el('#wear').getAttribute('aria-pressed')
     await hit('#wear')
     await wait(before=>document.getElementById('wear').getAttribute('aria-pressed')!==before,beforeWear)
     const beforeHistory=await tick()
     check(beforeHistory===1,'暂停时磨损开关单步生效')
     await el('#scrub').focus();await page.keyboard.press('ArrowLeft')
     await entered(0)
     await el('#live').waitFor({state:'visible'})
     check(await el('#wear').getAttribute('aria-pressed')===beforeWear,'历史帧显示当时磨损开关')
     await hit('#live');await entered(beforeHistory)
     check(await el('#wear').getAttribute('aria-pressed')!==beforeWear,'回到当前磨损状态')
     await hit('#hold')
     await wait(()=>document.getElementById('hold').getAttribute('aria-pressed')==='false')
     await pause()
     const off=await exportFile('release',false)
     check(off.held===false&&off.commands.some(r=>r.cmd.type==='hold'&&!r.cmd.on),'自主释放柔性支承')
     await hit('#reset');await entered(0);await settled()
     check(await el('#hold').getAttribute('aria-pressed')==='true','复位后恢复初始支承')
     if(process.argv.includes('--gestures-only'))return
   }
   const one=await step()
   check(one===1,'单步')
   await hit('#pause')
   await wait(()=>+document.getElementById('scrub').value>=3)
   await pause()
   const mark=await state('paused')
   await page.waitForTimeout(120)
   check(mark.tick>=3&&mark.tick===await tick(),'运行与暂停稳定')
   await hit('#save');await page.waitForTimeout(350)
   s.saveNote=await el('#notice').textContent()
   await step()
   await restore(mark.tick)
   const loaded=await state('loaded')
   check(loaded.tick===mark.tick&&loaded.selected===mark.selected&&loaded.assembled===mark.assembled,'本地档恢复同一选件与步号')
   await step()
   const top=await step()
   await el('#scrub').focus()
   await page.keyboard.press('ArrowLeft');await entered(top-1)
   await el('#live').waitFor({state:'visible'})
   const hist=await layout('historyLayout')
   await shot('history')
   check(JSON.stringify(hist.slider)===JSON.stringify(layout0.slider),'切换回看时滑杆稳定')
   await hit('#previous');await entered(top-2)
   await hit('#next');await entered(top-1)
   await hit('#live');await entered(top)
   check(await el('#live').isHidden(),'历史前后步与回到当前')
   await el('#scrub').focus();await page.keyboard.press('ArrowLeft')
   await entered(top-1)
   await hit('#branch');await el('#live').waitFor({state:'hidden',timeout:22000});await settled()
   check(await tick()===top-1,'历史分支')
   await hit('#record');await shot('record')
   await hit('#original');await entered(top);await settled()
   check(await tick()===top,'恢复自动保留的原记录')
   await hit('#record');await hit('#pin');await page.waitForTimeout(120)
   await step()
   await hit('#record');await hit('#original');await entered(top);await settled()
   check(await tick()===top,'恢复指定对照帧')
   if(process.argv.includes('--skip-tool'))return
   const part=process.env.UI_PART||'A2'
   await select(part)
   const takeOff=await state('beforeTool')
   await hit('#remove')
   await wait(n=>+document.getElementById('scrub').value>n,takeOff.tick)
   await pause()
   const active=await state('activeTool')
   await shot('active-tool')
   const entry=await exportFile('tool')
   check(entry.commands.some(r=>r.cmd.type==='pull'&&r.cmd.mode==='remove'&&r.cmd.id===part),'确实提交拆离工具')
   check(entry.tool?.id===part && Math.hypot(...entry.tool.force)>0,'拆离后有正牵引力')
   check(entry.tick===active.tick && entry.parts>=35,'导出完整检查帧')
   check(active.status.includes('已暂停')&&active.traction.includes('暂停'),'牵引暂停文案')
   await step()
   const direct=await exportFile('first-direct',false)
   check(direct.tick===entry.tick+1,'直接步进一帧')
   if(await el('#stop').isVisible()){
     await hit('#stop');await page.waitForTimeout(150)
     if(await el('#stop').isVisible()&&await el('#pause').getAttribute('data-label')==='运行')await step()
     await el('#stop').waitFor({state:'hidden'})
     await pause();passed('停止牵引')
   }
   await hit('#reset');await entered(0);await settled()
   await importFile(entry.file,entry.tick)
   const resumed=await state('reloadedTool')
   check(!resumed.note.includes('已停止牵引'),'恢复时无上一轮停止提示')
   await shot('reloaded')
   const same=await exportFile('reloaded')
   check(same.checkpoint===entry.checkpoint&&same.designHash===entry.designHash&&same.selected===entry.selected,'导入导出逐项检查帧相同')
   await step()
   const after=await state('afterReloadStep')
   const first=await exportFile('first-restored',false)
   check(after.tick===entry.tick+1&&first.checkpoint===direct.checkpoint,'重载后首步逐项一致')
   if(await el('#stop').isVisible()){
     await hit('#stop');await page.waitForTimeout(100)
     if(await el('#stop').isVisible()&&await el('#pause').getAttribute('data-label')==='运行')await step()
     await pause()
   }
   await menu()
   check(await el('#fit').isEnabled(),'离位后可操作装回')
   await leave()
   await hit('#reset');await entered(0);await settled()
   await state('reset')
   check(await el('#pause').getAttribute('data-label')==='运行','重开后回到暂停')
 }catch(error){
   report.failures.push([key,error.stack.slice(0,1600)])
   console.log(key,error.message.slice(0,500))
   await shot('failure').catch(()=>{})
   await state('failure').catch(()=>{})
 }finally{
   check(s.errors.length===0,'浏览器无页面错误')
   check(s.requests.every(r=>r.startsWith('file:')||r.startsWith('blob:')),'没有访问外网')
   await ctx.close();save()
 }
}
;(async()=>{
 const software=process.argv.includes('--software')
 report.software=software
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-background-networking','--no-first-run','--enable-unsafe-swiftshader',...(software?['--use-angle=swiftshader']:[])]})
 try{for(const key of wanted.length?wanted:['desk','small','touch'])await run(browser,key)}
 finally{
   await browser.close()
   report.hashAfter=sha(copy)
   report.sourceAfter=sha(source)
   save()
 }
 assert.equal(report.hashAfter,hash)
 if(report.failures.length){console.log(report.failures.map(a=>[a[0],a[1].slice(0,100)]));process.exitCode=1}
})().catch(e=>{console.error(e);process.exitCode=1})
