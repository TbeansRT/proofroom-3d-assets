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
  await click('part1');await click('fit2');await click('save')
  assert.equal(await txt('version'),'定型稿')
  await click('restore');await click('recover')
  assert.equal(await txt('version'),'定型稿')
  if(!inline){await p.reload();await $('loading').waitFor({state:'hidden'});assert.equal(await txt('version'),'定型稿')}
  await pull();await click('compare');await wait('对照完成')
  assert.equal(await txt('count'),'24')
  if(dev){
   const s=await inspect()
   console.log('STEN',s.count,s.total)
   assert.ok(s.tape.some(([m,r])=>Math.abs(m.sway-r.sway)>.005))
   assert.ok(s.tape.every(([m,r])=>m.travel===r.travel));assert.ok(s.tape.some(([m])=>m.travel>1&&m.stroke>.98))
   assert.ok(s.tape.every(([m,r])=>Object.values(m).every(Number.isFinite)))
  }
  await click('impact');const t=await txt('frame')
  await shot('sten')
  await click('part0');assert.equal(await txt('frame'),t)
  await p.keyboard.press('ArrowRight')
  assert.notEqual(t,await txt('frame'))
  await click('part2');await shot('finger');await click('play')
  await p.waitForTimeout(350);await click('exit')
  console.log('storage, 8 shots, part selection, peak, replay passed')
  const bounds=await $('viewer').boundingBox()
  await p.mouse.move(bounds.x+bounds.width*.54,bounds.y+bounds.height*.5)
  await p.mouse.down({button:'right'});await p.mouse.move(bounds.x+bounds.width*.38,bounds.y+bounds.height*.62,{steps:4});await p.waitForTimeout(250)
  if(dev)assert.ok(Math.abs((await inspect()).pose.pos.x)>.04)
  await p.mouse.up({button:'right'});await wait('晃动记录完成')
  await click('shake');await wait('晃动记录完成');await click('reload')
  await wait('手动换匣');assert.equal(await txt('count'),'24');await click('reload')
  await click('drop');await p.waitForTimeout(1980)
  if(dev){const s=await inspect();console.log('fall',s.pose.pos.y);assert.ok(s.pose.pos.y< -2)}
  await click('drop');await click('m3')
  await click('dust');await click('part0');await click('fit0')
  await pull()
  if(dev)await p.waitForFunction(()=>Math.abs(window.inspectGame().pose.motion.travel)<.08)
  await click('compare');await wait('对照完成')
  assert.equal(await txt('count'),'22');await shot('m3')
  if(dev){const s=await inspect();assert.ok(s.tape.some(([m,r])=>Math.abs(m.travel-r.travel)>.001));assert.ok(s.tape.some(([m])=>m.stroke>.98));assert.ok(s.tape.every(([m])=>Math.abs(m.travel)<.16));assert.deepEqual(s.fits,[[1,2,1],[0,1,1]])}
  await click('reload');await wait('手动换匣');await click('reload')
  await click('slow')
  await p.keyboard.down('Space');await p.waitForTimeout(420);await p.keyboard.up('Space');await wait('试射完成')
  assert.ok(+await txt('count')<30);await click('slow')
  await click('fire');await wait('试射完成')
  await click('impact');await shot('mmag');await click('exit')
  await click('right');await click('left');await click('persp')
  await click('help');await click('close')
  await click('sten')
  assert.equal(await txt('version'),'定型稿')
  for(const width of [1024,736,390,320]){
   await p.setViewportSize({width,height:940})
   await p.waitForTimeout(100)
   assert.ok(await $('proofroom').evaluate(e=>e.scrollWidth<=e.clientWidth+1))
  }
  assert.equal(errors.length,0)
  console.log('STEN/M3, impulse and pull, reload, drop, slow motion, dust, 4 widths passed')
 }catch(e){await p.screenshot({path:'work/range/error-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
