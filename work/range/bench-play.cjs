const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,path.resolve(path.dirname(process.execPath),'..')]}))

// node work/range/bench-play.cjs [touch|phone] [extra|model ...]
// Run against an existing debug.html. All input goes through the page's
// buttons and canvas. The inspector only observes the normal animation loop.
const phone=process.argv.includes('phone'),touch=phone||process.argv.includes('touch')
const primary=[['sten','D1',32],['m3','C5',30],['kar98k','C3',5],['m1911','C1',7]]
const extra=[['smle','C5',10,'B047'],['glock17','D1',17,'D074'],['p320','D1',17,'D164'],['pdp','D1',18,'D181']]
const requested=process.argv.slice(2).filter(a=>a!=='touch'&&a!=='phone')
const cases=requested.length?requested.flatMap(arg=>{
 if(arg==='extra')return extra
 const item=[...primary,...extra].find(([model])=>model===arg)
 assert.ok(item,'unknown model '+arg)
 return [item]
}):primary
;(async()=>{
 const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
 const page=await b.newPage({offline:true,hasTouch:touch,isMobile:touch,
  viewport:phone?{width:390,height:844}:touch?{width:820,height:960}:{width:1366,height:948}})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,250))})
 const client=touch?await page.context().newCDPSession(page):null
 const finger=(type,x,y)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:x===undefined?[]:[{id:1,x,y}]})
 const down=async(x,y)=>{
  if(touch)return finger('touchStart',x,y)
  await page.mouse.move(x,y);await page.mouse.down()
 }
 const move=(x,y)=>touch?finger('touchMove',x,y):page.mouse.move(x,y,{steps:5})
 const up=()=>touch?finger('touchEnd'):page.mouse.up()
 const $=id=>page.locator('#'+id)
 const click=el=>touch?el.tap():el.click()
 const tap=id=>click($(id))
 const row=k=>page.locator('[data-piece="'+k+'"]')
 const inspect=()=>page.evaluate(()=>{
  const {id,room,ammo,running,pose:{bench,events,motion}}=window.inspectGame()
  return {id,room,ammo,running,bench,events,motion}
 })
 const wait=async(fn,arg)=>{
  const h=await page.waitForFunction(fn,arg)
  try{return await h.jsonValue()}finally{await h.dispose()}
 }
 const onTable=async k=>{
  const p=await wait(key=>window.inspectGame().pose.bench.parts.find(x=>x.key===key&&(x.table||x.blocker)),k)
  assert.ok(!p.blocker,'part obstructed by '+p.blocker)
  assert.ok(p.colliders>0&&p.mass>0&&p.source===0)
  return p
 }
 let stage='opening'

 async function lift(key){
  // The first impact can rebound. Sample a supported pose for the pick.
  await page.waitForTimeout(420)
  await onTable(key)
  await tap('locatePart')
  // A projected centre may fall in a hole. Check the selection at real
  // pointer-down before dragging, so empty space cannot rotate the camera.
  await click(row('A1'))
  await $('viewer').scrollIntoViewIfNeeded()
  const r=await $('viewer').boundingBox()
  const probes=[[0,0]]
  for(const d of [.02,.04,.06,.08,.1,.13])probes.push([0,d],[0,-d],[d,0],[-d,0])
  for(const [u,v] of probes){
   const part=await onTable(key)
   const x=r.x+(1+part.screen[0])*r.width/2+u*r.height
   const y=r.y+(1-part.screen[1])*r.height/2+v*r.height
   await down(x,y)
   try{
    if((await inspect()).bench.selected!==key)continue
    await move(x+12,y-r.height*.20)
    await wait(({key,y})=>{
     const t=window.inspectGame().pose.bench,p=t.parts.find(x=>x.key===key)
     return t.drag===key&&!p.table&&p.p[1]>y+.08
    },{key,y:part.p[1]})
    // Let the grip settle before releasing it. An immediate flick can
    // throw the piece into the assembly instead of putting it down.
    await page.waitForTimeout(460)
    assert.equal((await inspect()).bench.drag,key)
    return
   }finally{await up()}
  }
  assert.fail('pointer could not pick up '+key)
 }
 async function slide(direction){
  const pin=page.locator('.pin').first()
  await pin.waitFor({state:'visible'})
  // A narrow screen scrolls down to the parts list. Bring the entire
  // canvas back before reading the handle's changing screen coordinates.
  await $('viewer').scrollIntoViewIfNeeded()
  const r=await pin.boundingBox(),x=r.x+r.width/2,y=r.y+r.height/2
  await down(x,y)
  try{
   assert.ok(await $('gesture').isVisible(),'handle did not capture the pointer')
   await move(Math.max(5,Math.min(page.viewportSize().width-5,x+direction*220)),y)
   await wait(sign=>{const m=window.inspectGame().pose.motion;return sign<0?m.stroke<.01:m.travel<.002},direction)
  }finally{await up()}
 }
 async function shoot(model,detached){
  const manual=model==='kar98k'||model==='smle'
  await tap('persp')
  if(!detached)await tap('right')
  if(!detached||manual){
   await slide(-1)
   if(manual)await slide(1)
   // The regular status strip is collapsed while the workbench is open.
   await $('state').filter({hasText:'可以试射'}).waitFor({state:detached?'attached':'visible'})
  }
  const before=await inspect()
  assert.equal(before.room,detached?3:0)
  if(detached)assert.ok(before.bench.operate)
  if(touch){
   const trigger=$('touchTrigger')
   await trigger.waitFor({state:'visible'})
   await trigger.scrollIntoViewIfNeeded()
   assert.ok(await trigger.isEnabled(),'touch trigger disabled')
   const r=await trigger.boundingBox(),x=r.x+r.width/2,y=r.y+r.height/2
   assert.ok(await trigger.evaluate((el,[x,y])=>el.contains(document.elementFromPoint(x,y)),[x,y]),'touch trigger covered')
   await finger('touchStart',x,y)
  }else await page.keyboard.down('Space')
  try{await wait(n=>window.inspectGame().pose.events>n,before.events)}
  finally{if(touch)await finger('touchEnd');else await page.keyboard.up('Space')}
  await wait(()=>!window.inspectGame().running)
  if(touch)assert.equal(await $('touchTrigger').getAttribute('aria-pressed'),'false')
  const after=await inspect(),delta=after.events-before.events
  assert.ok(delta>0)
  assert.equal(before.ammo-after.ammo,delta)
  assert.equal(Number(await $('count').textContent()),after.ammo)
  assert.equal(after.bench.parts.length,detached?1:0)
  console.log('PASS',model,detached?'detached':'refitted',touch?'touchTrigger':'Space','events',before.events,'->',after.events,'ammo',before.ammo,'->',after.ammo)
 }
 try{
  page.setDefaultTimeout(12000)
  await page.goto(pathToFileURL(path.join(__dirname,'debug.html')).href,{waitUntil:'domcontentloaded',timeout:60000})
  await $('loading').waitFor({state:'hidden',timeout:60000})
  for(const [model,key,capacity,code] of cases){
   stage=model+' select '+key
   if(code){
    await tap('library')
    await click(page.locator('[data-sample="'+model+'"]'))
    await $('libraryDialog').waitFor({state:'hidden'})
   }else await tap(model)
   await tap('persp');await tap('teardown')
   await click(row(key))
   const initial=await inspect()
   if(code)assert.equal(initial.bench.code,code)
   assert.equal(initial.ammo,capacity)
   assert.ok(initial.bench.open&&initial.bench.selected===key)
   stage=model+' release '+key
   await tap('partAction')
   const part=await onTable(key)
   stage=model+' lift '+key
   await lift(key)
   await onTable(key)
   console.log('PASS',model,key,'table, pick and drop',part.colliders,'colliders')
   stage=model+' refit '+key
   await tap('tableView');await click(row(key));await tap('partAction')
   await wait(()=>!window.inspectGame().pose.bench.parts.some(p=>p.returning))
   assert.equal((await inspect()).bench.parts.length,0)
   assert.equal(await row(key).getAttribute('aria-pressed'),'true')
   assert.match(await row(key).getAttribute('title'),/在位/)
   stage=model+' refitted shot'
   await tap('outside');await shoot(model,false)
   stage=model+' detached shot'
   await tap('persp');await tap('teardown');await click(row(key));await tap('partAction')
   await onTable(key);await tap('tryMode');await shoot(model,true)
   await tap('outside')
  }
  assert.deepEqual(errors,[])
 }catch(e){
  console.error(stage,errors,JSON.stringify(await inspect().catch(()=>null)))
  throw e
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
