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
  const fireReady=()=>f.locator('#compare:enabled').waitFor({timeout:4500})
  const pause=ms=>p.waitForTimeout(ms)
  const drag=async (target,dx,dy=0,ms=290)=>{
   await target.waitFor({state:'visible',timeout:4200})
   const r=await target.boundingBox(),x=r.x+r.width/2,y=r.y+r.height/2
   await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+dx,y+dy,{steps:8})
   await pause(ms)
   if(dev)console.log('drag',dx,(await inspect()).pose.motion.stroke)
   await p.mouse.up()
  }
  const phase=async n=>{if(dev)await $('proofroom').screenshot({path:'work/range/pull-'+n+'.png'})}
  await click('xray')
  for(const [i,cap] of [[0,32],[1,30]]){
   if(i)await click('m3')
   await phase(i+'-open')
   assert.ok(await $('compare').isDisabled())
   await p.keyboard.down('Space');await p.waitForTimeout(230);if(dev)assert.ok((await inspect()).pose.motion.finger<-.06);await p.keyboard.up('Space');await wait('手动操作')
   assert.equal(+await txt('count'),cap)
   await drag(pin(0),-32)
   await wait('手动操作')
   if(dev)assert.ok((await inspect()).pose.motion.stroke>.98)
   assert.ok(await $('compare').isDisabled())
   if(!i){
    await click('reload');await wait('手动换匣');await click('reload');assert.ok(await $('compare').isDisabled())
    await click('part3')
    await click('dust')
   }
   await drag(pin(0),-224)
   await fireReady()
   await pause(780)
   await phase(i+'-catch')
   if(dev){
    const s=await inspect()
    console.log('release',s.pose.motion.stroke,s.pose.motion.contact,s.pose.motion.travel)
    assert.ok(s.pose.motion.stroke<.08&&s.pose.motion.contact>0)
    assert.ok(Math.abs(s.pose.motion.travel)<.09)
   }
   await click('touch')
   assert.ok(await $('exit').isVisible())
   await click('exit')
   await click('fire')
   await wait('试射完成')
   assert.ok(+await txt('count')<cap)
   await fireReady()
   for(const n of [1,2,3,4,5]){
    await click('step'+n);assert.equal(await $('step'+n).getAttribute('aria-pressed'),'true')
   }
   await click('exit')
   const left=+await txt('count')
   await click('compare');await wait('对照完成')
   assert.equal(+await txt('count'),left-8)
   await fireReady()
   console.log('physical input and 8 event shots passed',i)
   await click('outside')
   await drag(pin(0),155)
   await fireReady()
   await click('xray')
  }
  assert.equal(errors.length,0)
 }catch(e){await p.screenshot({path:'work/range/err-pull-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
