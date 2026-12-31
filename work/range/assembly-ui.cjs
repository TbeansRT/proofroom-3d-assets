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
  const middle=async el=>{
   await el.waitFor({state:'visible',timeout:4200})
   const r=await el.boundingBox()
   return [r.x+r.width/2,r.y+r.height/2]
  }
  const pause=ms=>p.waitForTimeout(ms)
  await click('outside')
  assert.equal(await f.locator('[id^=fit]').count(),0)
  const original=await txt('rangeLabel')
  assert.match(original,/间隙.*\d/)
  const changeSlider=async(n,field,val)=>{
   await click('design')
   await $('selection').locator('button').nth(n).click()
   await $(field).evaluate((e,v)=>{e.value=String(v);e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'))},val)
   await click('try')
   await click('outside')
  }
  const value=async i=>{
   await click('part'+i)
   return parseFloat((await txt('rangeLabel')).match(/[\d.]+/)[0])
  }
  const a=await value(0)
  await changeSlider(0,'widthValue',85)
  const wider=await value(0)
  assert.ok(wider>a)
  await click('save')
  await changeSlider(0,'widthValue',115)
  const narrower=await value(0)
  assert.ok(narrower<a)
  await click('recover');assert.equal(await value(0),wider)
  await click('restore');assert.equal(await value(0),a)
  const t=await value(2)
  await changeSlider(5,'widthValue',110);assert.ok((await value(2))<t)
  await click('restore')
  const width=await value(1)
  await changeSlider(6,'widthValue',130);assert.equal(await value(1),0)
  await click('persp');await click('right')
  await click('mag')
  // An over-wide tray starts outside the mouth and cannot be retained.
  await $('count').filter({hasText:/^00$/}).waitFor({state:'visible'})
  if(!await $('sparePin').isVisible())await click('mag')
  assert.equal(+await txt('count'),0)
  const [tx,ty]=await middle($('socketMark'))
  await p.mouse.move(...await middle($('sparePin')));await p.mouse.down();await p.mouse.move(tx,ty,{steps:8});await pause(440)
  assert.match(await txt('gesture'),/发生接触|接触匣座/)
  await p.mouse.up();await pause(410)
  assert.equal(+await txt('count'),0)
  await click('restore');assert.equal(await value(1),width)
  if(!inline){
   const saved=await p.evaluate(()=>JSON.parse(localStorage.getItem('proofroom-physics-v3')))
   assert.ok(!saved.fits&&!saved.saved)
   assert.equal(saved.finalPlans[0].items[0].size,.85)
   await p.evaluate(s=>localStorage.setItem('proofroom-physics-v3',JSON.stringify({...s,revision:4,fits:[[0,2,2],[2,0,1]],saved:[[2,2,2],null]})),saved)
   await p.reload();await $('loading').waitFor({state:'hidden'})
   assert.equal(await value(0),a)
   await click('recover');assert.equal(await value(0),wider)
  }
  console.log({original,wider,narrower,t,width},'edited shapes, blocked mouth, save/load ok')
  assert.equal(errors.length,0)
 }catch(e){await p.screenshot({path:'work/range/err-assembly-ui-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
