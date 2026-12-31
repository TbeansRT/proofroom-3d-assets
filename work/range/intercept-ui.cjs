const {chromium}=require('playwright'),{resolve}=require('path'),{pathToFileURL}=require('url'),assert=require('node:assert/strict')
const arg=s=>process.argv.includes(s),dev=arg('dev'),inline=arg('inline')
;(async()=>{
 const b=await chromium.launch({executablePath:arg('edge')?'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe':'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader']})
 const errors=[]
 const p=await b.newPage({viewport:{width:inline?1024:1366,height:945},offline:!inline})
 try{
  p.setDefaultTimeout(10000)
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
  await click('outside')
  for(const i of [0,1]){
   if(i)await click('m3')
   const cap=i?30:32
   const a=await middle(pin(0))
   await grab(a);await to(a.x-214,a.y,360)
   await p.keyboard.down('Space');await pause(340)
   assert.ok(await $('fire').isEnabled())
   assert.match(await txt('gesture'),/抓住(曲柄|拉机柄).*扳机按下/)
   assert.equal(+await txt('count'),cap)
   if(dev){
    const s=await inspect()
    assert.ok(s.pose.motion.finger<-.1&&s.pose.motion.stroke<.08)
   }
   await p.keyboard.up('Space');await pause(330)
   assert.match(await txt('gesture'),/可同时按空格/)
   if(dev){
    const s=await inspect()
    assert.ok(s.pose.motion.finger>-.03&&s.pose.motion.stroke<.08)
   }
   await p.keyboard.down('Space');await pause(235)
   await shot('handle-held'+i)
   await p.mouse.up()
   await $('count').filter({hasNotText:String(cap)}).waitFor()
   await p.keyboard.up('Space');await wait('试射完成')
   assert.ok(+await txt('count')<cap)
   console.log(i,'external concurrent input and independent releases passed',await txt('count'))
   await fireReady()
   await click('xray');await click('part3');await click('slow')
   const target=await middle($('detail'))
   await p.mouse.move(target.x,target.y)
   await p.keyboard.down('Space')
   if(dev)await p.waitForFunction(()=>{const m=window.inspectGame().pose.motion;return m.stroke>.24&&m.stroke<.76&&Math.abs(m.speed)>1})
   else await pause(i?262:194)
   await p.mouse.down();await pause(850)
   assert.match(await txt('gesture'),/抓住枪机.*扳机按下/)
   if(dev){
    const s=await inspect()
    console.log(i,'grip',s.pose.motion.stroke,s.pose.motion.speed,s.pose.motion.travel)
    assert.ok(Math.abs(s.pose.motion.speed)<1)
    assert.ok(s.tape.some(([m])=>m.stroke>.1&&m.stroke<.9))
    assert.ok(s.pose.motion.finger<-.08)
   }
   await shot('intercept'+i)
   await to(target.x-176,target.y,880)
   if(dev){
    const s=await inspect()
    assert.ok(s.pose.motion.stroke<.15)
    if(i)assert.ok(Math.abs(s.pose.motion.travel)<.12)
   }
   await to(target.x+38,target.y,900)
   if(dev)assert.ok((await inspect()).pose.motion.stroke>.18)
   await p.keyboard.up('Space');await pause(590)
   assert.match(await txt('gesture'),/可同时按空格/)
   if(dev)assert.ok((await inspect()).pose.motion.finger>-.05)
   await p.mouse.up()
   assert.ok(await $('gesture').isHidden())
   await click('slow');await pause(890)
   if(dev)assert.ok(!(await inspect()).running)
   console.log(i,'X-ray grip during motion, reverse drag, release passed',await txt('state'))
   await click('outside')
  }
  assert.equal(errors.length,0)
 }catch(e){await p.screenshot({path:'work/range/err-intercept-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
