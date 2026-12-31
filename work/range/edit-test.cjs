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
  const pull=async()=>{
   const target=f.locator('.pin').first()
   await target.waitFor({state:'visible',timeout:4200})
   const r=await target.boundingBox(),x=r.x+r.width/2,y=r.y+r.height/2
   await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(Math.max(2,x-230),y,{steps:6})
   await p.waitForTimeout(245);await p.mouse.up()
   await f.locator('#compare:enabled').waitFor({timeout:3500})
  }
  await click('design');await $('editPreset').selectOption('2');await click('try');await pull();await click('fire');await wait('试射完成')
  assert.equal(await txt('count'),'29')
  for(const j of [1,2,3,4,5]){
   await click('step'+j)
   assert.equal(await txt('count'),j<3?'30':'29')
   assert.equal(await txt('serial'),'虚拟弹 03')
   assert.equal(await $('step'+j).getAttribute('aria-pressed'),'true')
   if(dev){
    const s=await inspect()
    assert.equal(s.visual.phase,j)
    assert.equal(s.pose.replayed,j===5?3:2)
   }
  }
  console.log('3 shots, 5 stages, ammo and serial passed')
  let prev=await txt('frame')
  await click('outside');assert.equal(await txt('frame'),prev);await click('xray');assert.equal(await txt('frame'),prev)
  await click('design');assert.ok(await $('fire').isHidden())
  await p.keyboard.press('ArrowRight')
  if(dev)assert.equal((await inspect()).plans[0].items[0].pos[0],.025)
  await click('undo');await click('right')
  const r=await $('layer').boundingBox(),w=r.width,h=r.height
  const scale=w/Math.max(8.92,3.61*w/h)
  const dx=r.x+w/2+.73*scale,dy=r.y+h/2-.78*scale
  const drag=async(x,y,u,v)=>{
   await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(u,v,{steps:5});await p.mouse.up()
  }
  await drag(dx,dy,dx+28,dy+25)
  if(dev)assert.ok((await inspect()).plans[0].items[0].pos[0]>.12)
  await click('undo')
  await click('newPlate')
  const a=r.x+w/2-.6*scale,z=r.x+w/2+1.2*scale,low=r.y+h-13
  for(const [x,y] of [[a,dy-19],[z,dy-19],[z,low],[a,low]])await p.mouse.click(x,y)
  await click('newPlate')
  assert.equal(await txt('chosen'),'板件 1')
  await click('drill')
  await drag((a+z)/2,dy+51,(a+z)/2+25,dy+53)
  assert.match(await txt('tip'),/圆孔 1/)
  await $('depthValue').focus();await p.keyboard.press('ArrowRight');assert.equal(await txt('depthOut'),'105%')
  await $('capInput').selectOption('18');await $('editPreset').selectOption('1')
  await click('lockDraft');await click('remove')
  assert.notEqual(await txt('chosen'),'板件 1')
  await click('fromSaved');assert.equal(await $('selection').locator('button').count(),8)
  await click('right');await shot('board')
  if(dev)console.log('board',JSON.stringify((await inspect()).plans[0].items[7]))
  await click('try')
  assert.equal(await txt('count'),'18')
  await pull();await click('fire');await wait('试射完成');assert.equal(await txt('count'),'17')
  console.log('editor drag, undo, polygon, hole, thickness, restore, single shot passed')
  await click('outside');await click('right');await click('drop')
  await p.waitForTimeout(2500)
  if(dev){
   const s=await inspect();console.log('drop hits',s.contacts,'pos',s.pose.pos.y)
   assert.ok(s.contacts>0)
  }
  await $('touch').waitFor({timeout:2800})
  await click('touch');assert.ok(await $('exit').isVisible());await shot('contact')
  await click('drop');await click('m3')
  assert.equal(await txt('count'),'30')
  await click('design');assert.equal(await $('selection').locator('button').count(),7)
  await click('sten')
  assert.equal(await $('selection').locator('button').count(),8)
  await click('try');assert.equal(await txt('count'),'18')
  if(!inline){
   await p.reload();await $('loading').waitFor({state:'hidden'})
   assert.equal(await txt('count'),'18');await click('design')
   assert.equal(await $('selection').locator('button').count(),8)
  }
  console.log('drop contact, replay, per-prop persistence passed')
  assert.equal(errors.length,0)
 }catch(e){await p.screenshot({path:'work/range/err-edit-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
