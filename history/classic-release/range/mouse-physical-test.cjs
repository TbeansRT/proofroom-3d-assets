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

  const point=async el=>{const {x,y}=await middle(el);await p.mouse.click(x,y)}
  assert.equal(await f.locator('#fire,#drop,#compare,#shake,#lid,#reload,.pin:is(button),[accesskey]').count(),0)
  await click('outside');await click('right');await pause(340)
  await p.keyboard.press('r');await p.keyboard.press('q')
  assert.equal(await $('mag').getAttribute('aria-pressed'),'false')
  assert.equal(await $('slow').getAttribute('aria-pressed'),'false')
  for(const i of [0,1]){
   if(i){await click('m3');await click('right')}
   await shot('mouse-out-'+i)
   const trig=await middle(pin(2));await click('markers');await grab(trig);await pause(160)
   assert.match(await txt('triggerState'),/按下/)
   await p.keyboard.down('Space');await p.mouse.up();await pause(90)
   assert.match(await txt('triggerState'),/按下/)
   await p.keyboard.up('Space');await pause(90)
   assert.match(await txt('triggerState'),/松开/)
   await click('markers')
   console.log('trigger direct, combined releases without markers',i)
   const handle=await middle(pin(0))
   await click('markers');await grab(handle);await to(handle.x-205,handle.y)
   await p.keyboard.down('Space');await pause(220)
   assert.match(await txt('gesture'),/扳机按下/)
   await p.keyboard.up('Space');await pause(210)
   assert.match(await txt('gesture'),/可同时按空格/)
   await p.mouse.up();await wait('可以试射');await click('markers')
   if(i){await point(pin(3));await pause(500);assert.match(await pin(3).textContent(),/打开/);await point(pin(3));await pause(650)}
   console.log('independent hand and space, cover',i)
   await click('mag');await pause(260);await shot('mouse-mag-'+i)
   const mag=await middle(pin(1)),fresh=await middle($('sparePin')),dy=(fresh.y-mag.y)/.8
   assert.equal(await $('releasePin').isVisible(),false)
   await point($('releaseMark'));await pause(180)
   assert.match(await txt('state'),/释放钮受压/)
   await grab(mag);await to(mag.x,mag.y+dy*.34)
   await p.keyboard.down('Space');await pause(380);await p.keyboard.up('Space')
   assert.equal(await txt('triggerState'),'扳机松开')
   assert.match(await txt('gesture'),/未卡住/)
   await to(mag.x-116,mag.y+dy*1.31);await p.mouse.up();await pause(370)
   assert.equal(+await txt('count'),0)
   const socket=await middle($('socketMark'))
   if(dev)console.log('empty socket vs loaded center',socket,mag)
   await grab(await middle($('sparePin')));await to(socket.x,socket.y+dy*.82);await to(socket.x,socket.y,450)
   assert.match(await txt('gesture'),/已卡住/)
   await p.mouse.up();await pause(350)
   assert.equal(+await txt('count'),i?30:32)
   console.log('release, drag with space, replacement',i)
   await click('right');await pause(160)
   const b=await $('viewer').boundingBox(),xx=b.x+b.width*.52,yy=b.y+b.height*(i?.32:.35)
   let dropped=false
   for(let k=0;k<4&&!dropped;k++){
    await p.mouse.click(xx,b.y+b.height*(.33+k*.05),{button:'right'})
    await pause(140)
    dropped=(await txt('mouseHint')).includes('拾起')
   }
   assert.ok(dropped)
   await pause(1450);await shot('mouse-fall-'+i)
   if(dev){
    const pose=(await inspect()).pose
    console.log('measured drop',pose.pos.y,'resting on dropped tray',pose.restingOnTray)
    assert.ok(pose.pos.y<-.6||pose.pos.y<0&&pose.restingOnTray)
   }
   // A previously dropped magazine can support the body above the floor.
   for(const y of [.5,.45,.4,.35,.3,.25,.2,.15,.55,.6,.65,.7,.75]){
    await p.mouse.click(b.x+b.width*.5,b.y+b.height*y);await pause(160)
    if(!(await txt('mouseHint')).includes('拾起'))break
   }
   assert.ok(!(await txt('mouseHint')).includes('拾起'))
   console.log('mouse drop and pickup',i)
  }
  await click('design');await click('newPlate');await click('cancelDraw')
  assert.ok(await $('cancelDraw').isHidden())
  await click('try')
  for(const width of [1024,736,390,320]){
   await p.setViewportSize({width,height:940});await pause(125)
   assert.ok(await $('proofroom').evaluate(e=>e.scrollWidth<=e.clientWidth+1))
  }
  assert.equal(errors.length,0)
  console.log('mouse editor and 4 widths passed')
 }catch(e){await p.screenshot({path:'work/range/err-gesture-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
