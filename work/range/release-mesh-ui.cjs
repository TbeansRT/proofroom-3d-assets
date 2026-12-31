const {chromium}=require('playwright'),{resolve}=require('path'),{pathToFileURL}=require('url'),assert=require('node:assert/strict')
const arg=s=>process.argv.includes(s),dev=arg('dev'),inline=arg('inline')
;(async()=>{
 const b=await chromium.launch({executablePath:arg('edge')?'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe':'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader']})
 const errors=[]
 const p=await b.newPage({viewport:{width:inline?1024:1366,height:945},offline:!inline})
 try{
  p.setDefaultTimeout(12000);p.setDefaultNavigationTimeout(80000)
  p.on('pageerror',e=>{console.log(e.stack?.slice(0,400));errors.push(e.message)})
  p.on('console',m=>{if(m.type()==='error'){console.log(m.text().slice(0,320));errors.push(m.text())}})
  await p.goto(pathToFileURL(resolve(inline?'work/range/preview.html':dev?'work/range/debug.html':'outputs/样枪试制室-斯登与M3.html')).href)
  const f=inline?p.frameLocator('iframe'):p,$=s=>f.locator('#'+s),click=key=>$(key).click(),txt=k=>$(k).textContent()
  const shot=async n=>{if(dev)await $('detail').screenshot({path:'work/range/t-'+n+'.png'})}
  const inspect=()=>p.evaluate(()=>window.inspectGame())
  await $('loading').waitFor({state:'hidden',timeout:80000})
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
  const load=async n=>{await $('count').filter({hasText:new RegExp('^0*'+n+'$')}).waitFor({state:'visible',timeout:4800})}
  const pressure=async pressed=>{
   assert.equal(await $('releaseMark').evaluate(e=>e.classList.contains('pressed')),pressed)
   if(dev)assert.equal((await inspect()).visual.pressure,pressed)
  }
  async function remove(id,control,count){
   const [x,y]=await middle($(control))
   await grip([x,y]);await pause(190)
   await pressure(true);await load(count)
   assert.ok(await see($('gesture')),'one press must also grip the magazine')
   if(dev){
    const s=await inspect()
    assert.ok(s.pose.motion.tab>.9&&s.visual.showMag&&!s.visual.carried)
   }
   await shot('bearing-open'+id)
   const distance=control==='releaseMark'?inline&&id?165:250:120
   await drag(x,y+(id?1:-1)*distance)
   await load(0);await pressure(true)
   if(dev)assert.ok((await inspect()).visual.carried)
   await p.mouse.up();await pause(350);await pressure(false)
   if(dev){
    const s=await inspect()
    assert.ok(!s.visual.carried&&s.pose.motion.tab<.01)
   }
  }
  async function pull(id){
   const [x,y]=await middle(pin(1))
   await grip([x,y]);await drag(x,y+(id?155:-105))
  }
  const status=async label=>{
   const s=dev?await inspect():null,m=s?.pose.motion
   console.log(label,await txt('partTitle'),await txt('count'),...(m?[m.seat,m.tab,m.padForce].map(n=>n?.toFixed(4)):[]))
  }
  for(const id of [0,1]){
   await click('outside')
   if(id)await click('m3')
   const view=id?'right':'top',count=id?30:32
   await click(view);await click('part1');await pause(620)
   await shot('bearing-outer'+id);await status('start '+id)
   await load(count)
   await click('xray');await click(view);await click('part1')
   await pause(350);await shot('bearing-inside'+id)
   const before=await camera()
   await pull(id);await status('drag')
   await shot('bearing-load'+id)
   await load(count)
   assert.match(await txt('partTitle'),/横边受力/)
   if(dev){
    const state=await inspect()
    assert.ok(state.pose.motion.padForce>0&&state.pose.motion.seat<.04)
   }
   await p.mouse.up();await pause(300)
   await remove(id,'releaseMark',count)
   await load(0);await pause(500);await status('out')
   assert.deepEqual(await camera(),before)
   await shot('bearing-empty'+id)
   // With an empty housing, move only the control and never grab a spare.
   await grip(await middle($('releaseMark')))
   await pause(150);await pressure(true);await load(0)
   if(dev)assert.ok(!(await inspect()).visual.carried)
   await p.mouse.up();await pause(220);await pressure(false)
   if(!await see($('sparePin')))await click('mag')
   const [tx,ty]=await middle($('socketMark'))
   await grip(await middle($('sparePin')))
   await drag(tx,ty+(id?90:-90));await drag(tx,ty)
   await status('replace')
   await load(count)
   await p.keyboard.down('Space');await pause(100)
   if(dev)assert.ok((await inspect()).visual.pressed)
   await p.keyboard.up('Space')
   await p.mouse.up();await pause(550);await status('rest')
   await load(count)
   await pull(id);await pause(220);await status('pull new')
   await load(count)
   assert.match(await txt('partTitle'),/横边受力/)
   await p.mouse.up();await pause(230)
   assert.deepEqual(await camera(),before)
   await remove(id,'releasePin',count)
   if(inline&&id){
    // A sandbox can miss the release outside its host frame.
    const [sx,sy]=await middle($('socketMark'))
    await grip(await middle($('sparePin')))
    await drag(sx,sy+90);await drag(sx,sy)
    await p.mouse.up();await pause(300);await load(count)
    const [x,y]=await middle($('releaseMark'))
    await grip([x,y]);await pause(150);await drag(x,y+250);await load(0)
    await p.mouse.up();await pause(100)
    await p.mouse.move(x,y-12);await pause(170)
    await pressure(false);assert.ok(!await see($('gesture')))
    console.log('release outside frame and return passed')
   }
   assert.deepEqual(await camera(),before)
   // An extra push can make the guide and the button bear at the same time.
   // Releasing there must leave the same stock available for actual cycles.
   const [sx,sy]=await middle($('socketMark'))
   await grip(await middle($('sparePin')))
   // Keep the same input timing with no render frames between targets.
   // The vertical gesture must not take over the horizontal drag's time.
   if(dev&&id)await p.evaluate(()=>{
    const next=window.requestAnimationFrame,queue=[]
    window.requestAnimationFrame=fn=>queue.push(fn)
    window.resumeFrames=()=>{
     window.requestAnimationFrame=next
     for(const fn of queue)window.requestAnimationFrame(fn)
     delete window.resumeFrames
    }
   })
   await drag(sx,sy+(id?90:-90))
   if(dev&&id){
    await p.mouse.move(sx,sy+89)
    const s=await inspect()
    await p.evaluate(()=>window.resumeFrames())
    assert.ok(s.total>=75,'horizontal drag lost time during a missed frame: '+s.total)
    assert.ok(Math.abs(s.visual.carried.x)<.55&&s.visual.carried.d>.77,'tray must be below the opening')
   }
   await drag(sx,sy+(id?-24:24))
   await load(count);await p.mouse.up();await pause(500);await load(count)
   await status('firm insert')
   assert.deepEqual(await camera(),before)
   if(await see($('sparePin')))await click('mag')
   await click('outside');await click('right');await click('part0');await pause(200)
   const [ax,ay]=await middle(pin(0))
   await grip([ax,ay]);await drag(ax-210,ay);await p.mouse.up()
   await $('state').filter({hasText:'可以试射'}).waitFor({state:'visible',timeout:5000})
   await p.keyboard.press('Space',{delay:245});await pause(500)
   // Slow rendering can leave the first shot pending after keyup. Wait for
   // the readout to change, then compare it to events from the same frame.
   const readout=$('count').filter({hasNotText:new RegExp('^0*'+count+'$')})
   await readout.waitFor({state:'visible',timeout:4800})
   const {left,showMag,carried,events}=await readout.evaluate((el,debug)=>{
    const s=debug?window.inspectGame():null
    return {left:+el.textContent,showMag:s?.visual.showMag,carried:!!s?.visual.carried,events:s?.pose.events}
   },dev)
   await status('after firing')
   assert.ok(left>0&&left<count)
   if(dev){
    assert.ok(showMag&&!carried)
    assert.equal(events,count-left)
   }
  }
  assert.equal(errors.length,0)
 }catch(e){await p.screenshot({path:'work/range/err-bearing-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
