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
   await click('highDrag')
   await drag(pin(0),-224);await fireReady()
   await click('fire')
   await wait('动量不足')
   await click('part1')
   const r=await $('releaseMark').boundingBox()
   assert.ok(r)
   await p.mouse.click(r.x+r.width/2,r.y+r.height/2)
   await pause(260)
   await drag($('detail'),0,i?156:-156,550)
   await p.mouse.move(r.x+r.width/2,r.y+r.height/2)
   await $('sparePin').waitFor({state:'visible',timeout:3200})
   await pause(750)
   assert.equal(+await txt('count'),0)
   if(dev){
    const s=await inspect()
    assert.equal(s.visual.counter.key,1)
    assert.equal(s.visual.stack,0)
    assert.ok(!s.visual.showMag&&s.visual.counter.separate)
    assert.equal(s.pose.events,0)
   }
   const target=await $('socketMark').boundingBox(),spare=await $('sparePin').boundingBox()
   await drag($('sparePin'),target.x+target.width/2-spare.x-spare.width/2,target.y+target.height/2-spare.y-spare.height/2,470)
   await click('reload')
   await pause(680)
   assert.equal(+await txt('count'),cap)
   if(dev){
    const s=await inspect()
    assert.equal(s.visual.counter.key,1)
    assert.equal(s.visual.stack,cap)
   }
   await click('part3')
   const pt=await pin(0).boundingBox()
   assert.ok(pt)
   const x=pt.x+pt.width/2-36,y=pt.y+pt.height/2
   await p.mouse.move(x,y)
   await p.mouse.down()
   await p.mouse.move(x-251,y,{steps:12})
   await pause(500)
   await p.mouse.up()
   await wait('未击发弹已抛出')
   assert.equal(+await txt('count'),cap)
   if(dev){
    const s=await inspect()
    assert.equal(s.pose.events,0)
    assert.deepEqual(s.pose.loose.filter(x=>x[0]==='round').map(x=>x[3]),[1])
   }
   console.log('kept independent object through exchange, direct mesh drag',i)
   await click('clean')
  }
  assert.equal(errors.length,0)
 }catch(e){await p.screenshot({path:'work/range/err-swap-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
