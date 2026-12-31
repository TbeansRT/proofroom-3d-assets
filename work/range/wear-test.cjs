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
  const toggle=$('wearToggle'),saved=async()=>p.evaluate(()=>JSON.parse(localStorage.getItem('proofroom-physics-v3')))
  const expect=async enabled=>assert.equal(await toggle.getAttribute('aria-checked'),String(enabled))
  await expect(true)
  const pull=async()=>{
   const [x,y]=await middle(pin(0))
   await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x-210,y,{steps:7});await pause(420);await p.mouse.up()
   await wait('可以试射')
  }
  const tap=async()=>{
   await click('slow');await p.keyboard.press('Space',{delay:190});await click('slow');await pause(850)
  }
  for(const id of [0,1]){
   if(id)await click('m3')
   await click('persp');await click('right');await click('design')
   await f.locator('button[data-material=wood]').click()
   await click('wearToggle');await expect(false);await click('try')
   await pull();await tap()
   assert.match(await txt('momentum'),/动量 \d+ \/ 75/)
   assert.ok(await $('retry').isHidden())
   assert.equal(await $('life').getAttribute('value'),'100')
   assert.equal(+await txt('count'),id?30:32)
   if(dev){
    const g=await inspect()
    assert.equal(g.pose.events,0);assert.ok(g.visual.unfired);assert.equal(g.visual.damage[0],0)
    assert.ok(!g.pose.loose.some(e=>e[0]==='chip'))
   }
   // The recorder continues after impact. Compare the same completed
   // recording, even on a device where it takes more than 850 ms.
   await $('frame').evaluate(el=>new Promise(resolve=>{
    const done=()=>{clearTimeout(timer);observer.disconnect();resolve()}
    const observer=new MutationObserver(()=>{clearTimeout(timer);timer=setTimeout(done,300)})
    let timer=setTimeout(done,300)
    observer.observe(el,{childList:true,characterData:true,subtree:true})
   }))
   if(dev)assert.ok(!(await inspect()).running)
   const trace=await txt('frame'),reading=await txt('momentum')
   await click('wearToggle');await expect(true)
   assert.equal(await txt('frame'),trace);assert.equal(await txt('momentum'),reading)
   await click('design');await click('try');await pull();await tap()
   await $('retry').waitFor({state:'visible'})
   if(dev){const g=await inspect();assert.ok(g.coil.visible&&!g.coil.block);assert.equal(g.visual.damage[0],1)}
   await click('wearToggle');await expect(false)
   assert.ok(await $('retry').isVisible())
   await click('retry');await expect(false)
   assert.ok(await $('retry').isHidden())
   console.log('wear on/off, existing damage, retry',id)
   if(!inline){
    assert.equal((await saved()).wearEnabled,false)
    await p.reload();await $('loading').waitFor({state:'hidden'});await expect(false)
   }
   await click('wearToggle');await expect(true)
  }
  console.log('wear passed')
  assert.equal(errors.length,0)
 }catch(e){await p.screenshot({path:'work/range/err-wear-test-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
