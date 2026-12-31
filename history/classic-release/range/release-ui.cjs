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
  const startInput=async mouse=>{
   if(mouse){await p.mouse.move(...await middle(pin(2)));await p.mouse.down()}
   else await p.keyboard.down('Space')
  }
  const stopInput=mouse=>mouse?p.mouse.up():p.keyboard.up('Space')
  await click('outside');await click('right')
  for(const [id,cap] of [[0,32],[1,30]]){
   if(id){await click('m3');await click('right')}
   const [x,y]=await middle(pin(0))
   await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x-215,y,{steps:6})
   await pause(340);await p.mouse.up()
   await wait('可以试射')
   assert.equal(+await txt('count'),cap)
   for(const [mouse,short] of [[false,true],[true,false],[true,true],[false,false],[false,true]]){
    const before=+await txt('count')
    if(short)await click('slow')
    await startInput(mouse)
    if(short)await pause(195)
    else await pause(485)
    await stopInput(mouse)
    if(short)await click('slow')
    assert.equal(await txt('triggerState'),'扳机松开')
    await wait('试射完成')
    const remaining=+await txt('count')
    if(short)assert.equal(before-remaining,1)
    else assert.ok(before-remaining>=2&&before-remaining<=7)
    assert.ok(remaining>0)
    if(dev){
     const g=await inspect(),m=g.pose.motion
     assert.ok(m.stroke<.04&&m.contact>0&&Math.abs(m.speed)<.001)
     assert.ok(m.finger>-.03)
     assert.equal(g.pose.events,cap-remaining)
     assert.equal(g.hits.length,before-remaining)
     const released=g.hits.filter(h=>!h[3]).length
     assert.ok(released<=1)
     if(short)assert.equal(released,1)
     const frames=g.tape.map(([q])=>q)
     const peak=frames.findLastIndex(q=>q.impact>2)
     assert.ok(peak>=0&&frames.slice(peak+1).some(q=>q.stroke<.05&&q.contact>0))
    }
    if(short){
     await click('touch')
     assert.match(await txt('inspect'),/100%.*扳机松开/)
     await click('exit')
    }
    await pause(260)
    assert.equal(+await txt('count'),remaining)
    console.log(id,mouse?'mouse':'key',short?'tap':'hold',before+' -> '+remaining,await txt('momentum'))
   }
   await shot('natural-release-'+id)
   if(!id){
    await $('preset').selectOption('1')
    const before=+await txt('count')
    await startInput(false);await pause(690);await stopInput(false);await wait('试射完成')
    assert.equal(+await txt('count'),before-1)
    await $('preset').selectOption('0')
   }
  }
  assert.equal(errors.length,0)
  console.log('PASS both models: release while moving, repeat without an extra drag, both control paths and playback')
 }catch(e){
  console.log('failure',await p.locator('body').innerText().then(s=>s.slice(0,500)))
  if(dev)console.log(await p.evaluate(()=>{const g=window.inspectGame();return [g.pose.motion,g.hits,g.running,g.visual]}))
  await p.screenshot({path:'work/range/err-release-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true})
  throw e
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
