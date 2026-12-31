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
  const pull=async(catchExpected=true)=>{
   const target=f.locator('.pin').first()
   await target.waitFor({state:'visible',timeout:4200})
   const r=await target.boundingBox(),x=r.x+r.width/2,y=r.y+r.height/2
   await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(Math.max(2,x-230),y,{steps:6})
   await p.waitForTimeout(245);await p.mouse.up()
   if(catchExpected)await f.locator('#compare:enabled').waitFor({timeout:3500})
  }
  const move=async(x,y,dx,dy,button='left')=>{
   await p.mouse.move(x,y);await p.mouse.down({button});await p.mouse.move(x+dx,y+dy,{steps:7});await p.mouse.up({button})
  }
  const mat=id=>$('materials').locator('[data-material="'+id+'"]')
  const sel=i=>$('selection').locator('button').nth(i).click()
  await click('design')
  const r=await $('layer').boundingBox(),x=r.x+r.width*.52,y=r.y+r.height*.48
  const before=dev?(await inspect()).plans[0]:null
  await move(x,y,91,-64,'right')
  assert.match(await txt('country'),/自由视角/)
  await move(x,y,38,32,'middle')
  await p.mouse.wheel(0,-164)
  await click('focusPart');await mat('wood').click()
  assert.equal(await txt('weightOut'),'54%')
  await shot('grain')
  if(dev){
   const s=await inspect()
   assert.deepEqual(s.plans[0].items[0].pos,before.items[0].pos)
   assert.equal(s.plans[0].items[0].material,'wood')
  }
  await $('weightValue').focus();await p.keyboard.press('ArrowRight')
  assert.equal(await txt('weightOut'),'55%')
  await click('undo');assert.equal(await txt('weightOut'),'54%')
  await sel(5);await mat('rubber').click();await $('frictionValue').focus();await p.keyboard.press('ArrowLeft')
  assert.equal(await txt('frictionOut'),'199%')
  await sel(0);assert.equal(await txt('weightOut'),'54%')
  await click('lockDraft');await click('resetOne')
  assert.equal(await txt('weightOut'),'100%')
  await click('fromSaved')
  assert.equal(await txt('weightOut'),'54%')
  await sel(5);assert.equal(await txt('frictionOut'),'199%')
  await sel(0)
  console.log('orbit, pan, focus, independent profiles, undo and restore passed')
  if(!inline){
   await p.reload();await $('loading').waitFor({state:'hidden'});await click('design')
   assert.equal(await txt('weightOut'),'54%')
  }
  await shot('wood-board')
  if(arg('uiOnly'))return
  await click('try');await pull(false)
  await $('retry').waitFor({state:'visible',timeout:4000})
  console.log('wear',await txt('wearText'),await txt('state'),await txt('count'))
  assert.match(await txt('wearText'),/碎裂|破裂/)
  await p.waitForTimeout(240)
  assert.match(await txt('result'),/弹簧末端位移/)
  assert.match(await txt('cycleHint'),/单簧保留/)
  await shot('after-break')
  if(dev){
   const s=await inspect()
   const free=s.tape.map(([m])=>m.spring-m.stroke)
   assert.ok(s.coil.visible&&!s.coil.block)
   assert.ok(Math.max(...free)>.4)
   console.log('spring visible, block gone, free motion',s.coil,Math.max(...free))
  }
  await click('touch')
  await shot('impact-wood')
  if(dev){
   const s=await inspect()
   console.log('impact frame',s.at,'pieces',s.pose.loose.map(f=>f[0]))
   assert.ok(s.pose.loose.some(e=>e[0]==='chip'))
   assert.ok(s.visual.damage[0]>=1&&s.coil.visible&&!s.coil.block)
  }
  await p.keyboard.press('ArrowLeft')
  if(dev){const s=await inspect();assert.ok(s.visual.damage[0]<1&&s.coil.block&&s.coil.visible)}
  await click('exit');await click('retry');assert.equal(await txt('count'),'32')
  await click('design');assert.equal(await txt('weightOut'),'54%')
  await click('basePlan');await click('try');await pull();await click('fire');await wait('试射完成')
  assert.ok(await $('retry').isHidden())
  console.log('break, fragments, replay, retry and original passed')
  assert.equal(errors.length,0)
 }catch(e){await p.screenshot({path:'work/range/err-mat-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
