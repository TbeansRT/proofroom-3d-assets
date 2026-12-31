const {chromium}=require('playwright'),path=require('node:path'),{pathToFileURL}=require('node:url'),assert=require('node:assert/strict')
const arg=s=>process.argv.includes(s),dev=arg('dev'),inline=arg('inline')
;(async()=>{
 const browser=await chromium.launch({executablePath:arg('edge')?'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe':'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader']})
 const errors=[],p=await browser.newPage({viewport:{width:inline?1024:1366,height:948},offline:!inline})
 const f=inline?p.frameLocator('iframe'):p,$=key=>f.locator('#'+key),click=k=>$(k).click(),txt=k=>$(k).textContent(),wait=t=>p.waitForTimeout(t)
 const pin=i=>f.locator('.pin').nth(i)
 const inspect=()=>p.evaluate(()=>window.inspectGame())
 const middle=async el=>{
  await el.waitFor({state:'visible',timeout:5400})
  const b=await el.boundingBox()
  return [b.x+b.width/2,b.y+b.height/2]
 }
 const grip=async ([x,y])=>{await p.mouse.move(x,y);await p.mouse.down()}
 const drag=async (x,y,t=330)=>{await p.mouse.move(x,y,{steps:7});await wait(t)}
 const pull=async (dx,dy=0,el=pin(0))=>{
  const [x,y]=await middle(el)
  await grip([x,y]);await drag(x+dx,y+dy,420);await p.mouse.up();await wait(470)
 }
 const key=async (n=370)=>{await p.keyboard.press('Space',{delay:n});await wait(520)}
 try{
  p.setDefaultTimeout(9000);p.setDefaultNavigationTimeout(80000)
  p.on('pageerror',e=>{console.log(e.stack?.slice(0,550));errors.push(e.message)})
  p.on('console',m=>{if(m.type()==='error'){console.log(m.text().slice(0,355));errors.push(m.text())}})
  await p.goto(pathToFileURL(path.resolve(inline?'work/range/preview.html':dev?'work/range/debug.html':'outputs/样枪试制室-斯登与M3.html')).href)
  await $('loading').waitFor({state:'hidden',timeout:80000})
  const amount=async n=>await $('count').filter({hasText:new RegExp('^0*'+n+'$')}).waitFor({state:'visible'})
  const stages=async()=>{
   await click('xray')
   await click('part3')
   for(let n=1;n<=5;n++){
    const step='step'+n
    await click(step)
    assert.equal(await $(step).getAttribute('aria-pressed'),'true')
    if(dev)assert.equal((await inspect()).visual.phase,n)
   }
   await click('exit');await click('outside')
  }
  await click('outside');await click('kar98k');await click('right')
  await amount(5)
  assert.equal(await txt('mag'),'桥夹')
  await pull(-172)
  if(dev)assert.ok((await inspect()).pose.motion.stroke<.01)
  await pull(172)
  await $('state').filter({hasText:'可以试射'}).waitFor({state:'visible'})
  await grip(await middle(pin(2)));await wait(225);await p.mouse.up()
  await amount(4);await key(235);await amount(4)
  if(dev)assert.ok((await inspect()).visual.counter.used)
  await pull(-172)
  await stages()
  await click('mag')
  await pull(0,129,$('sparePin'));await amount(5)
  await click('mag')
  console.log('PASS Kar98k manual travel, pointer trigger, spent counter, playback and strip')
  await click('m1911');await amount(7)
  // Measure clearance in the actual overview, then drag without leaving it.
  const view=dev?(await inspect()).view:null,rect=await $('viewer').boundingBox()
  const [rx,ry]=await middle($('releasePin')),[,heel]=await middle(pin(1))
  const travel=(heel-ry)*1.44
  assert.ok(heel+travel+10<rect.y+rect.height,'space below M1911 grip')
  await grip([rx,ry]);await drag(rx+travel*.3,ry+travel,670);await amount(0)
  if(dev){
   const s=await inspect()
   assert.ok(s.visual.carried?.d>3.4&&s.visual.carried.stock===7)
   assert.deepEqual(s.view,view)
  }
  // The pointer started on the loaded catch. Push past that resting point
  // while it is still depressed, then check after release and settling.
  await drag(rx-3,ry-10,760);await p.mouse.up();await wait(1350);await amount(7)
  if(dev)assert.deepEqual((await inspect()).view,view)
  console.log('PASS M1911 overview clearance, full withdrawal and return')
  await click('right')
  await pull(-210)
  await $('state').filter({hasText:'可以试射'}).waitFor({state:'visible'})
  await key(660);await amount(6)
  if(dev)assert.equal((await inspect()).pose.events,1)
  await stages()
  await key(230);await amount(5)
  if(dev)assert.equal((await inspect()).pose.events,2)
  await click('part1');await wait(220)
  if(inline)await $('detail').evaluate(el=>el.scrollIntoView({block:'center'}))
  const [,markY]=await middle($('releaseMark'))
  const down=Math.min(225,p.viewportSize().height-40-markY)
  await pull(down*.3,down,$('releaseMark'));await amount(0)
  if(inline)await $('viewer').evaluate(el=>el.scrollIntoView({block:'center'}))
  if(!await $('sparePin').isVisible())await click('mag')
  const [tx,ty]=await middle($('socketMark'))
  await grip(await middle($('sparePin')))
  // Move the spare clear of the grip before bringing it up in right view.
  await drag(tx-.3*travel,ty+travel,470)
  await drag(tx-28,ty+93);await drag(tx,ty,0);await amount(7)
  // A held magazine can supply the counter before it reaches the seat.
  // Wait for the rendered displacement, then check retention hands-off.
  await $('inspect').filter({hasText:/弹匣位移 -?0\.0[0-3]\d/}).waitFor({state:'attached'})
  await p.mouse.up();await wait(870);await amount(7)
  assert.ok(!await $('gesture').isVisible())
  console.log('PASS M1911 spring return, single input, playback and mouse swap')
  if(dev){
   // The counter can read zero even if the original item is wedged.
   const landed=stock=>p.waitForFunction(n=>window.inspectGame().pose.loose.some(
    ([kind,hit,,,count])=>kind==='mag'&&hit&&count===n),stock)
   await click('kar98k');await click('m1911');await click('persp')
   const [x0,y0]=await middle($('releasePin')),dy=((await middle(pin(1)))[1]-y0)*.32
   await grip([x0,y0]);await drag(x0+dy*.30,y0+dy,420)
   await p.mouse.up();await landed(7)
   console.log('PASS M1911 partially drawn loaded magazine reaches floor')
   // A stationary press should also release the original empty item.
   await click('kar98k');await click('m1911');await click('right')
   await pull(-210)
   await $('state').filter({hasText:'可以试射'}).waitFor({state:'visible'})
   for(let n=6;n>=0;n--){await key(125);await amount(n)}
   await $('state').filter({hasText:'空仓挂机'}).waitFor({state:'visible'})
   await click('persp');await wait(410)
   await grip(await middle($('releasePin')))
   await landed(0)
   await p.mouse.up();await wait(1600)
   const s=await inspect(),dropped=s.pose.loose.filter(e=>e[0]==='mag')
   assert.equal(dropped.length,1)
   assert.equal(dropped[0][4],0)
   assert.ok(!s.visual.pressure&&!s.visual.showMag&&!s.visual.carried)
   const [x,y]=dropped[0][5],r=await $('viewer').boundingBox()
   await grip([r.x+(1+x)*r.width/2,r.y+(1-y)*r.height/2])
   await wait(160)
   assert.equal((await inspect()).visual.carried?.stock,0)
   await p.mouse.up()
   console.log('PASS M1911 empty magazine falls to the floor and can be recovered')
  }
  assert.deepEqual(errors,[])
 }catch(err){await p.screenshot({path:'work/range/err-classic-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw err}
 finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
