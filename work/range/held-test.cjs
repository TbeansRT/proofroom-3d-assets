const {chromium}=require('playwright'),{resolve}=require('path'),{pathToFileURL}=require('url'),assert=require('node:assert/strict')
const arg=s=>process.argv.includes(s),dev=arg('dev'),inline=arg('inline')
;(async()=>{
 const b=await chromium.launch({executablePath:arg('edge')?'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe':'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader']})
 const errors=[]
 const p=await b.newPage({viewport:{width:inline?1024:1366,height:945},offline:!inline})
 try{
  p.setDefaultTimeout(6600)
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
  const info=async label=>{
   if(!dev)return
   const s=await inspect(),m=s.pose.motion
   console.log(label,s.kind,s.running,s.total,'stroke',m.stroke,'finger',m.finger,m.contact,'seat',m.seat,'counter',s.visual.counter,'last spin',s.tape.slice(-125).reduce((a,[f])=>Math.max(a,f.impact),0))
  }
  const key=async(ms=120)=>{await p.keyboard.down('Space');await pause(ms);await p.keyboard.up('Space')}
  await click('outside')
  for(const i of [0,1]){
   if(i)await click('m3')
   const cap=i?30:32
   await drag(pin(0),-214);await fireReady()
   await click('reload')
   const mag=await middle(pin(1)),fresh=await middle($('sparePin'))
   const dy=(fresh.y-mag.y)/.8
   const move=(d,ms=310)=>to(mag.x,mag.y+dy*d,ms)
   await click('releasePin');await pause(240)
   await grab(mag);await move(.057)
   assert.match(await txt('gesture'),/未卡住/)
   assert.ok(await $('fire').isEnabled(),'space and trigger button stay live while dragging')
   await key(44);await pause(580)
   console.log(i,'hand',await txt('number'),await txt('gesture'),await txt('state'))
   assert.match(await txt('number'),/试射\s+01 发/)
   assert.match(await txt('gesture'),new RegExp('未卡住.*'+(cap-1)))
   if(dev){
    const s=await inspect()
    assert.equal(s.pose.events,1)
    assert.ok(!s.visual.locked&&s.pose.motion.seat>.035)
    assert.ok(s.tape.some(([m])=>m.finger<-.07&&m.seat>.035))
   }
   await shot('supported-'+i)
   await move(.38)
   await info('before shallow')
   await p.keyboard.down('Space')
   await pause(365);await info('shallow')
   await wait('未能接触')
   assert.match(await txt('number'),/试射\s+01 发/)
   assert.match(await txt('gesture'),new RegExp('未卡住.*'+(cap-1)))
   if(dev){
    const s=await inspect()
    assert.ok(s.pose.motion.finger<-.07&&s.pose.motion.stroke>.96&&s.pose.motion.seat>.3)
    assert.equal(s.pose.events,1)
   }
   await shot('low-'+i)
   await move(.51)
   await p.mouse.up();await pause(490)
   assert.equal(+await txt('count'),0)
   if(dev){
    const s=await inspect()
    assert.ok(s.pose.motion.finger<-.07)
    assert.equal(s.pose.loose.find(e=>e[0]==='mag')[4],cap-1)
   }
   await p.keyboard.up('Space');await pause(820)
   if(dev)assert.ok((await inspect()).pose.motion.finger>-.03)
   await grab(fresh);await move(.055)
   await key(144);await pause(240)
   assert.match(await txt('gesture'),new RegExp('未卡住.*'+cap))
   if(dev)assert.equal((await inspect()).pose.events,1)
   await move(0,490)
   await p.mouse.up();await pause(330)
   assert.equal(+await txt('count'),cap)
   await click('reload')
   await drag(pin(0),-216);await fireReady()
   await click('reload')
   await click('releasePin');await pause(235)
   await grab(mag);await move(1.32)
   await to(mag.x-106,mag.y+dy*.7)
   await key(64);await wait('未能接触')
   if(dev)assert.equal((await inspect()).pose.events,1)
   await move(.9);await move(0,470);await p.mouse.up();await pause(300)
   assert.equal(+await txt('count'),cap)
   await click('reload')
   console.log('PASS moving, holding, misses and release',i)
  }
  assert.equal(errors.length,0)
 }catch(e){await p.screenshot({path:'work/range/err-held-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
