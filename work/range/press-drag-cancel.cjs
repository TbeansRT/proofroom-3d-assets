const {chromium}=require('playwright'),{resolve}=require('path'),{pathToFileURL}=require('url'),assert=require('node:assert/strict')
const arg=s=>process.argv.includes(s),dev=arg('dev'),inline=arg('inline')
// Every cancellation starts in its own storage and physics context.
// A partly released magazine can keep moving after a previous mouseup.
async function trial(b,id,reason){
 const errors=[]
 const p=await b.newPage({viewport:{width:inline?1024:1366,height:945},offline:!inline})
 try{
  p.setDefaultTimeout(12000);p.setDefaultNavigationTimeout(80000)
  p.on('pageerror',e=>{console.log(e.stack?.slice(0,400));errors.push(e.message)})
  p.on('console',m=>{if(m.type()==='error'){console.log(m.text().slice(0,320));errors.push(m.text())}})
  await p.goto(pathToFileURL(resolve(inline?'work/range/preview.html':dev?'work/range/debug.html':'outputs/样枪试制室-斯登与M3.html')).href)
  const f=inline?p.frameLocator('iframe'):p,$=s=>f.locator('#'+s),click=key=>$(key).click()
  const inspect=()=>p.evaluate(()=>window.inspectGame())
  await $('loading').waitFor({state:'hidden',timeout:80000})
  const middle=async el=>{
   await el.waitFor({state:'visible',timeout:4200})
   const r=await el.boundingBox()
   return [r.x+r.width/2,r.y+r.height/2]
  }
  const pause=ms=>p.waitForTimeout(ms)
  const camera=async()=>dev?p.evaluate(()=>window.inspectGame().view):null
  const see=async el=>await el.isVisible()
  const grip=async([x,y])=>{await p.mouse.move(x,y);await p.mouse.down()}
  const load=async n=>{await $('count').filter({hasText:new RegExp('^0*'+n+'$')}).waitFor({state:'visible',timeout:4800})}
  const pressure=async pressed=>{
   assert.equal(await $('releaseMark').evaluate(e=>e.classList.contains('pressed')),pressed)
   if(dev)assert.equal((await inspect()).visual.pressure,pressed)
  }
  const view=id?'right':'top'
  if(id)await click('m3')
  await click('outside');await click(view);await click('part1');await pause(250)
  await load(id?30:32)
  await pressure(false)
  assert.ok(!await see($('gesture')))
  const loc=$('releaseMark')
  const [x,y]=await middle(loc)
  const before=await camera()
  await grip([x,y])
  if(reason==='rush'){
   await p.mouse.move(x,y+(id?263:-228))
   await pause(540)
   if(dev){const s=await inspect();console.log('immediate',id,s.pose.motion.tab,s.pose.motion.seat,s.visual.carried)}
   await load(0)
   await pressure(true)
  }else if(reason!=='click'){
   await pause(100)
   await pressure(true)
   if(reason==='blur')await $('detail').evaluate(()=>window.dispatchEvent(new Event('blur')))
   else await $('detail').evaluate((e,reason)=>{
    const id=1
    if(reason==='lostpointercapture')e.releasePointerCapture(id)
    else if(reason==='pointerdown')document.body.dispatchEvent(new PointerEvent(reason,{pointerId:id,buttons:1,bubbles:true}))
    else e.dispatchEvent(new PointerEvent(reason,{pointerId:id,bubbles:true}))
   },reason)
   if(reason==='lostpointercapture')await p.mouse.move(x+3,y)
   await pause(90)
   await pressure(false)
  }
  await p.mouse.up();await pause(300)
  await pressure(false)
  assert.ok(!await see($('gesture')))
  assert.deepEqual(await camera(),before)
  if(dev){const s=await inspect();console.log(id,reason,s.visual.showMag,s.pose.motion.tab.toFixed(3),s.pose.motion.seat.toFixed(3));assert.ok(s.pose.motion.tab<.3)}
  console.log('PASS',id,reason)
  assert.equal(errors.length,0)
 }catch(e){await p.screenshot({path:'work/range/err-interrupt-'+id+'-'+reason+'.png',fullPage:true});throw e}
 finally{await p.close()}
}
;(async()=>{
 const b=await chromium.launch({executablePath:arg('edge')?'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe':'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader']})
 try{
  for(const id of [0,1])for(const reason of ['click','blur','pointercancel','lostpointercapture','pointerdown','rush'])await trial(b,id,reason)
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
