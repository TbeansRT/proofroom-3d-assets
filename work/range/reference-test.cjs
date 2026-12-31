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
  if(inline){assert.equal(await $('xray').getAttribute('aria-pressed'),'true');await click('outside')}
  const pull=async()=>{
   const target=f.locator('.pin').first()
   await target.waitFor({state:'visible',timeout:4200})
   const r=await target.boundingBox(),x=r.x+r.width/2,y=r.y+r.height/2
   await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(Math.max(2,x-230),y,{steps:6})
   await p.waitForTimeout(245);await p.mouse.up()
   await f.locator('#compare:enabled').waitFor({timeout:3500})
  }
  const pin=i=>f.locator('.pin').nth(i)
  const modes=()=>$('preset').evaluate(s=>Array.from(s.options).filter(o=>!o.hidden).map(o=>o.textContent))
  assert.deepEqual(await modes(),['连发','单发'])
  assert.equal(await txt('count'),'32')
  await $('preset').selectOption('1')
  await click('right');await pull();await pin(2).waitFor()
  let c=await pin(2).boundingBox()
  await p.mouse.move(c.x+c.width/2,c.y+c.height/2);await p.mouse.down()
  await p.waitForTimeout(900);await p.mouse.up()
  await wait('试射完成')
  assert.equal(await txt('count'),'31')
  await click('xray');await click('step2');await shot('sten-slide')
  await click('step4');await shot('sten-back')
  console.log('Sten single-shot hold, linked movement and replay passed')
  await click('outside');await click('m3')
  assert.equal(await txt('count'),'30')
  assert.deepEqual(await modes(),['连发']);assert.ok(await $('preset').isDisabled())
  await pin(3).click()
  await p.waitForTimeout(750)
  assert.ok(await $('fire').isEnabled());assert.ok(await $('compare').isDisabled())
  assert.equal(await txt('count'),'30')
  await shot('lid')
  if(dev){const s=await inspect();assert.ok(s.pose.motion.lid>.99);assert.ok(s.tape.some(([m])=>m.lid<.5&&m.lid>.1))}
  c=await pin(3).boundingBox()
  await click('markers')
  await p.mouse.click(c.x+c.width/2,c.y+c.height/2)
  await wait('手动操作');assert.equal(await $('fire').isEnabled(),true)
  await click('markers');await click('xray');await pull();await click('fire');await wait('试射完成');await click('step2')
  await shot('m3-forward')
  if(!dev)await $('detail').screenshot({path:'work/range/end-'+(inline?'inline':'edge')+'.png'})
  await click('step5');await shot('m3-back')
  await click('exit');await click('design')
  assert.equal(await $('capInput').inputValue(),'30')
  await $('editPreset').selectOption('2')
  await click('try');await pull();await click('fire');await wait('试射完成')
  assert.equal(await txt('count'),'27')
  assert.match(await txt('version'),/自定/)
  await click('restore');assert.deepEqual(await modes(),['连发']);assert.equal(await txt('count'),'30')
  console.log('M3 cover, enabled input, pointer picking, original vs custom passed')
  await click('outside')
  for(const width of (dev?[320,390,640,736,754,815,1024,1280]:[320,1024])){
   if(inline&&width>1024)continue
   await p.setViewportSize({width,height:920})
   for(const k of ['outside','xray','design','outside']){
    await click(k);await p.waitForTimeout(65)
    const over=await $('proofroom').evaluate(el=>{
     const W=el.getBoundingClientRect()
     return [...el.querySelectorAll('button,select,input')].filter(e=>{const b=e.getBoundingClientRect();return b.width>0&&(b.right>W.right+1||b.left<W.left-1)}).map(e=>e.id||e.textContent)
    })
    if(over.length)console.log('oversize',k,width,over)
    assert.equal(await $('proofroom').evaluate(e=>e.scrollWidth>e.clientWidth+1),false)
   }
  }
  console.log('responsive checks passed')
  assert.equal(errors.length,0)
 }catch(e){await p.screenshot({path:'work/range/err-ref-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
