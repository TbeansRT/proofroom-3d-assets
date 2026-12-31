const {chromium}=require('playwright'),{resolve}=require('path'),{pathToFileURL}=require('url'),assert=require('node:assert/strict')
const arg=s=>process.argv.includes(s),dev=arg('dev'),inline=arg('inline')
;(async()=>{
 const b=await chromium.launch({executablePath:arg('edge')?'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe':'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader']})
 const second=arg('m3')
 async function run(detached){
 const errors=[]
 const p=await b.newPage({viewport:{width:inline?1024:1366,height:945},offline:!inline})
 try{
  p.setDefaultTimeout(12000);p.setDefaultNavigationTimeout(80000)
  p.on('pageerror',e=>{console.log(e.stack?.slice(0,400));errors.push(e.message)})
  p.on('console',m=>{if(m.type()==='error'){console.log(m.text().slice(0,320));errors.push(m.text())}})
  // Seed a separate save in a fresh context. Neither trial changes the
  // pointer path, the collision groups or the target motion.
  const saved={revision:6,tables:{1:{parts:[
   {key:'C3',p:[-5,-1.2,-2.5],q:[0,0,0,1]},
   {key:'C7',p:[4.4,-1.6,2.6],q:[0,0,0,1]}
  ]}}}
  if(detached&&!inline)await p.addInitScript(data=>localStorage.setItem('proofroom-physics-v3',JSON.stringify(data)),saved)
  await p.goto(pathToFileURL(resolve(inline?'work/range/preview.html':dev?'work/range/debug.html':'outputs/样枪试制室-斯登与M3.html')).href)
  const f=inline?p.frameLocator('iframe'):p,$=s=>f.locator('#'+s),click=key=>$(key).click(),txt=k=>$(k).textContent()
  const shot=async n=>{if(dev)await $('proofroom').screenshot({path:'work/range/t-'+n+'.png'})}
  const inspect=()=>p.evaluate(()=>window.inspectGame()),wait=s=>$('state').filter({hasText:s}).waitFor({state:'visible'})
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
  const drag=async(x,y)=>{await p.mouse.move(x,y,{steps:second?3:7});await pause(325)}
  await click('outside')
  if(detached&&inline)await $('proofroom').evaluate((_,data)=>window.dispatchEvent(new CustomEvent('openai:set_globals',{detail:{globals:{widgetState:{privateContent:data}}}})),saved)
  if(second)await click('m3')
  if(dev&&second)assert.equal(await p.evaluate(()=>window.proofWorld.bench.off('C3')),detached)
  await click('top')
  await click('part1')
  await pause(600)
  await shot('contact')
  const [heldX,heldY]=await middle($('releaseMark'))
  await grip([heldX,heldY]);await pause(180)
  await drag(heldX,heldY+(second?240:-240));await p.mouse.up()
  await pause(850)
  assert.equal(+await txt('count'),0)
  assert.equal(await $('releaseMark').evaluate(e=>e.classList.contains('pressed')),false)
  if(!await see($('sparePin')))await click('mag')
  const v=await $('viewer').boundingBox(),scale=v.width/Math.max(11.78,5.2*v.width/v.height)
  const [x,y]=await middle($('socketMark'))
  await grip(await middle($('sparePin')))
  const move=async(u,d,n=470)=>{
   const px=x+u*scale,py=y+(second?d:-d)*scale
   await p.mouse.move(px,py,{steps:second?3:10});await pause(n)
   // A repeated pointer event settles elapsed time at the same physical
   // target even when rendering is slower than the fixed simulation step.
   if(second)await p.mouse.move(px,py)
   if(dev){
    const s=await inspect()
    console.log({u,d,pos:s.visual.carried,button:s.pose.motion.tab,force:s.pose.motion.padForce,point:s.visual.buttonHit?.point,title:await txt('partTitle'),hint:await txt('gesture')})
   }
  }
  if(second){
   await move(1.1,-.8,700)
   await move(0,-.8)
   await move(0,-.29)
  }else{
   await move(-1.1,1.25,850)
   await move(-1.1,.13)
   await move(-.51,.13)
  }
  const strap=second&&!detached
  await shot(strap?'top-m3-sling':second?'top-m3-button':'side-button')
  assert.match(await txt('partTitle'),strap?/按钮间距/:/释放钮接触/)
  if(dev){
   const s=await inspect()
   assert.equal(s.visual.pressure,false)
   if(strap){
    const hit=await p.evaluate(()=>{
     const w=window.proofWorld,part=w.bench.physics('C3')
     w.bench.physics(null)
     return {impulse:part.impulse,gap:w.buttonGap}
    })
    console.log('C3 fitted',hit)
    assert.ok(hit.impulse>0&&hit.gap>0)
    assert.ok(!s.visual.buttonHit&&!s.pose.motion.padForce&&!s.pose.motion.tab)
   }else{
    assert.ok(s.pose.motion.padForce>0&&(second?s.pose.motion.tab>0:s.pose.motion.tab<.01))
    if(second)assert.ok(s.visual.buttonHit)
   }
  }
  if(second)await move(0,-.70)
  else await move(-1.1,.13)
  assert.match(await txt('partTitle'),/按钮间距/)
  if(dev){
   const s=await inspect()
   assert.ok(s.pose.motion.tab<.01)
   if(second)assert.ok(!s.visual.buttonHit&&!s.pose.motion.padForce&&!s.visual.pressure)
  }
  await p.mouse.up();await pause(500)
  assert.equal(+await txt('count'),0)
  if(strap)assert.ok(!await see($('touch')))
  else{
   await $('touch').click()
   assert.match(await txt('partTitle'),/释放钮接触/)
   if(second&&dev){
    const s=await inspect()
    assert.ok(s.review&&s.visual.buttonHit&&s.pose.played.padForce>0&&s.pose.played.tab>0)
    assert.equal(s.pose.played.padForce,Math.max(...s.tape.map(([m])=>m.padForce)))
   }
  }
  assert.equal(errors.length,0)
  console.log(strap?'PASS fitted C3 / no button load / release':'PASS side contact / release / replay')
 }catch(e){await p.screenshot({path:'work/range/err-side-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await p.close()}
 }
 try{await run(false);if(second)await run(true)}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
