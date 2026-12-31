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
  const move=async(x,y,dx,dy,button='left')=>{
   await p.mouse.move(x,y);await p.mouse.down({button});await p.mouse.move(x+dx,y+dy,{steps:7});await p.mouse.up({button})
  }
  const mat=id=>$('materials').locator('[data-material="'+id+'"]')
  const sel=i=>$('selection').locator('button').nth(i).click()
  await click('m3')
  await click('design')
  const r=await $('layer').boundingBox(),x=r.x+r.width/2,y=r.y+r.height/2
  await click('right')
  await move(x,y,84,-38,'right')
  await click('newPlate')
  for(const [u,w] of [[-120,5],[72,5],[72,99],[-120,99]])await p.mouse.click(x+u,y+w)
  await click('newPlate');assert.equal(await txt('chosen'),'板件 1')
  await click('drill')
  await move(x,y+52,18,4)
  assert.match(await txt('tip'),/圆孔 1/)
  await mat('rubber').click()
  await shot('angle-hole')
  if(dev){
   const a=(await inspect()).plans[1].items[7]
   assert.equal(a.material,'rubber')
   assert.equal(a.holes.length,1)
   assert.equal(a.pos[2],0)
  }
  await click('try');await click('drop');await p.waitForTimeout(1700)
  assert.equal(errors.length,0)
  console.log('angled sketch, hole, new rubber plate, drop passed')
  await click('design');await click('basePlan')
  for(const m of ['ceramic','rubber','alloy']){
   await sel(0);await mat(m).click();await click('try')
   await pull();await click('fire');await p.waitForTimeout(1080)
   console.log(m,await txt('wearText'),await txt('state'))
   if(dev){
    const s=await inspect()
    console.log('wear',s.visual.damage[0],s.pose.events,'pieces',s.pose.loose.filter(e=>e[0]==='chip').length)
    assert.ok(s.tape.every(([f])=>Object.values(f).every(Number.isFinite)))
   }
   if(m==='ceramic'){
    assert.ok(await $('retry').isVisible())
    assert.match(await txt('cycleHint'),/双簧保留/)
    if(dev){const s=await inspect();assert.ok(s.coil.visible&&!s.coil.block);await shot('coil-m3')}
   }
   if(m==='rubber')assert.ok(await $('retry').isHidden())
   await click('design')
  }
  await mat('wood').click()
  await $('toughnessValue').focus();await p.keyboard.press('End')
  assert.equal(await txt('toughnessOut'),'200%')
  await click('try');await pull();await click('fire');await p.waitForTimeout(1140)
  assert.ok(await $('retry').isHidden())
  console.log('same wood, adjusted game toughness, no first break',await txt('state'))
  assert.equal(errors.length,0)
 }catch(e){await p.screenshot({path:'work/range/err-angle-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
