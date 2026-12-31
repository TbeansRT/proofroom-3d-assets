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
  const middle=async el=>{
   await el.waitFor({state:'visible',timeout:4000})
   const r=await el.boundingBox();return {x:r.x+r.width/2,y:r.y+r.height/2}
  }
  const grab=async pt=>{await p.mouse.move(pt.x,pt.y);await p.mouse.down()}
  const to=async (x,y,ms=335)=>{await p.mouse.move(x,y,{steps:9});await pause(ms)}
  const snap=async label=>{if(dev)console.log(label,await txt('state'),await txt('count'),await txt('gesture'),await inspect().then(s=>[s.pose.motion.seat,s.pose.motion.tab,s.visual.carried,s.pose.loose.map(e=>e[0]),s.pose.events]))}
  await click('outside')
  for(const i of [0,1]){
   if(i)await click('m3')
   const cap=i?30:32,dir=i?1:-1
   await click('reload');await shot('manual-'+i)
   const mag=await middle(pin(1))
   const fresh=await middle($('sparePin'))
   const scale=(fresh.x-mag.x)/2.14,stepY=(fresh.y-mag.y)/.8
   console.log('measured',i,mag,fresh,scale,stepY)
   await grab(mag);await to(mag.x,mag.y+dir*scale*1.3);await snap('blocked')
   assert.equal(+await txt('count'),cap)
   await p.mouse.up();await pause(340)
   await click('releasePin');await pause(240)
   await grab(mag);await to(mag.x,mag.y+stepY*1.28);await to(mag.x-scale*1.6,mag.y+stepY*.8)
   await snap('carried');await shot('carried-'+i)
   assert.equal(+await txt('count'),0)
   if(dev)assert.ok((await inspect()).visual.carried.x< -1.2)
   await to(mag.x,mag.y+stepY*.86);await to(mag.x,mag.y)
   await p.mouse.up();await pause(360)
   assert.equal(+await txt('count'),cap)
   await click('releasePin');await pause(255)
   await grab(mag);await to(mag.x,mag.y+stepY*1.23);await to(mag.x-scale*1.6,mag.y+stepY*.8)
   await p.mouse.up();await pause(400)
   await grab(fresh);await to(mag.x,mag.y+stepY*.38)
   await snap('shallow');await shot('shallow-'+i)
   assert.equal(+await txt('count'),0)
   if(dev){
    const s=await inspect();assert.ok(!s.visual.locked&&s.pose.motion.seat>.2&&s.pose.motion.seat<.5)
   }
   await p.mouse.up();await pause(590)
   assert.equal(+await txt('count'),0)
   if(dev)assert.equal((await inspect()).pose.loose.filter(x=>x[0]==='mag').length,2)
   await grab(fresh);await to(mag.x,mag.y+stepY*.83);await to(mag.x,mag.y,420)
   await snap('all the way')
   if(dev)assert.ok((await inspect()).visual.locked)
   await p.mouse.up();await pause(460)
   assert.equal(+await txt('count'),cap)
   await shot('full-'+i)
   await click('reload');await click('xray')
   if(i){
    await click('lid');await pause(680)
    assert.ok(await $('fire').isEnabled())
    await drag(pin(0),-220);await fireReady()
    await click('fire');await wait('出口受阻')
    await snap('cover');await shot('closed-case')
    assert.equal(+await txt('count'),cap-1)
    if(dev){
     const s=await inspect();assert.ok(s.pose.motion.lid>.98&&s.pose.events===1&&s.visual.counter.used&&s.visual.counter.z>0)
     assert.equal(s.pose.loose.filter(e=>e[0]==='shell').length,0)
    }
    await click('lid');await pause(950)
    if(dev){const s=await inspect();assert.ok(s.pose.loose.some(e=>e[0]==='shell'))}
    assert.equal(+await txt('count'),cap-1)
   }
   await click('outside')
   console.log('manual pass',i)
  }
  assert.equal(errors.length,0)
 }catch(e){await p.screenshot({path:'work/range/err-manual-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
