const {chromium}=require('playwright'),{resolve}=require('path'),{pathToFileURL}=require('url'),assert=require('node:assert/strict')
const arg=s=>process.argv.includes(s),dev=arg('dev'),inline=arg('inline')
;(async()=>{
 const b=await chromium.launch({executablePath:arg('edge')?'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe':'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader']})
 const errors=[]
 const p=await b.newPage({viewport:{width:inline?1024:1366,height:945},offline:!inline})
 try{
  p.setDefaultTimeout(15000)
  p.on('pageerror',e=>{console.log(e.stack?.slice(0,400));errors.push(e.message)})
  p.on('console',m=>{if(m.type()==='error'){console.log(m.text().slice(0,320));errors.push(m.text())}})
  await p.goto(pathToFileURL(resolve(inline?'work/range/preview.html':dev?'work/range/debug.html':'outputs/样枪试制室-斯登与M3.html')).href)
  const f=inline?p.frameLocator('iframe'):p,$=s=>f.locator('#'+s),click=key=>$(key).click(),txt=k=>$(k).textContent()
  const shot=async n=>{if(dev)await $('proofroom').screenshot({path:'work/range/t-'+n+'.png'})}
  const inspect=()=>p.evaluate(()=>window.inspectGame()),wait=s=>$('state').filter({hasText:s}).waitFor({state:'visible'})
  await $('loading').waitFor({state:'hidden'})
  const pin=i=>f.locator('.pin').nth(i)
  const middle=async el=>{
   await el.waitFor({state:'visible',timeout:4200})
   const r=await el.boundingBox()
   return [r.x+r.width/2,r.y+r.height/2]
  }
  const pause=ms=>p.waitForTimeout(ms)
  const camera=async()=>dev?p.evaluate(()=>window.inspectGame().view):null
  const see=async el=>await el.isVisible()
  const grip=async([x,y])=>{await p.mouse.move(x,y);await p.mouse.down()}
  const drag=async(x,y)=>{await p.mouse.move(x,y,{steps:7});await pause(325)}
  const delta=async (i,key)=>{
   if(key==='free')return i?[0,125]:[-56,-105]
   if(i)return [0,125]
   if(key==='persp')return [-82,-76]
   if(key==='top'||key==='section'||key==='left')return [0,-125]
   return [0,125]
  }
  await click('outside')
  for(const i of arg('close')?[1]:[0,1]){
   if(i)await click('m3')
   for(const key of arg('close')?['section']:['persp','free','left','top','section']){
    await click('outside')
    await click('persp')
    if(key==='section')await click('xray')
    if(key==='free'){
     const box=await $('viewer').boundingBox()
     await p.mouse.move(box.x+box.width*.16,box.y+box.height*.24)
     await p.mouse.down({button:'right'})
     await p.mouse.move(box.x+box.width*.16+14,box.y+box.height*.24+34,{steps:6})
     await p.mouse.up({button:'right'})
     await click('in')
    }else await click(key)
    const before=await camera()
    await click('mag')
    await pause(145)
    console.log('view',i,key,await Promise.all([pin(1),$('releasePin'),$('sparePin')].map(see)))
    await shot('layout-'+key+'-'+i)
    assert.deepEqual(await camera(),before)
    const [x,y]=await middle(pin(1)),[dx,dy]=await delta(i,key)
    if(await see($('releasePin')))await p.mouse.click(...await middle($('releasePin')))
    else await p.mouse.click(...await middle($('releaseMark')))
    await pause(85)
    if(await see(pin(1))){
     await grip([x,y]);await drag(x+dx,y+dy)
     await p.mouse.up()
    }
    await $('count').filter({hasText:/^0+$/}).waitFor({state:'visible',timeout:5100})
    assert.equal(+await txt('count'),0)
    assert.deepEqual(await camera(),before)
    const [tx,ty]=await middle($('socketMark'))
    assert.ok(await $('sparePin').evaluate(el=>{const r=el.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.id==='viewer'}),'spare grip must be clear of controls')
    await grip(await middle($('sparePin')))
    await drag(tx+dx*.66,ty+dy*.66);await drag(tx,ty)
    await $('gesture').filter({hasText:/已卡住/}).waitFor({state:'visible',timeout:5100})
    if(dev)console.log(await txt('gesture'),(await inspect()).pose.motion.seat)
    assert.match(await txt('gesture'),/已卡住/)
    await p.mouse.up();await pause(320)
    assert.equal(+await txt('count'),i?30:32)
    assert.deepEqual(await camera(),before)
    console.log('full swap passed',i,key)
   }
  }
  assert.equal(errors.length,0)
 }catch(e){await p.screenshot({path:'work/range/err-reload-views-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
