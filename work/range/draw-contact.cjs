const {chromium}=require('playwright'),{resolve}=require('path'),{pathToFileURL}=require('url'),assert=require('node:assert/strict')
const arg=s=>process.argv.includes(s),dev=arg('dev'),inline=arg('inline')
;(async()=>{
 const b=await chromium.launch({executablePath:arg('edge')?'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe':'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader']})
 const errors=[]
 const p=await b.newPage({viewport:{width:inline?1024:1366,height:945},offline:!inline})
 try{
  p.setDefaultTimeout(15000)
  p.setDefaultNavigationTimeout(45000)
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
  for(const id of [0,1]){
   if(id)await click('m3')
   await click('design');await click('persp');await click('right')
   const {x,y,width,height}=await $('layer').boundingBox()
   const scale=width/Math.max(11.78,(id?5.06:5.2)*width/height)
   const u=x+width/2+scale*(id?-.49:.43),w=y+height/2+scale*(id?-1.19:-.91)*Math.cos(id?.202:.319)
   await click('newPlate')
   for(const [dx,dy] of [[-.12,-.30],[.12,-.30],[.12,.30],[-.12,.30]])await p.mouse.click(u+dx*scale,w+dy*scale)
   assert.match(await txt('tip'),/轮廓 4/)
   await click('newPlate')
   assert.equal(await txt('chosen'),'板件 1')
   await click('try')
   const pull=async(fracture=false)=>{
    const [cx,cy]=await middle(pin(0))
    await p.mouse.move(cx,cy);await p.mouse.down()
    await p.mouse.move(cx-190,cy)
    if(fracture)await wait('板件 1破裂')
    else await pause(430)
    await p.mouse.up()
    await pause(780)
   }
   await pull()
   await $('touch').filter({hasText:'板件接触'}).waitFor({state:'visible',timeout:2500})
   await click('touch')
   assert.match(await txt('inspect'),/板件 1/)
   if(dev){
    const g=await inspect()
    assert.ok(g.pose.played.stroke>.32&&g.pose.played.stroke<.82)
    assert.equal(g.visual.boardHit.index,7)
   }
   await shot('contact-playback-'+id)
   console.log('player-drawn plate and playback',id,await txt('inspect'))
   await click('exit')
   await click('design');await $('selection').locator('button').nth(7).click()
   await f.locator('button[data-material=wood]').click()
   await click('try')
   await pull(true)
   await $('retry').waitFor({state:'visible',timeout:3000})
   // A later motion message can replace the transient impact status.
   assert.match(await txt('wearText'),/板件 1破裂/)
   assert.match(await txt('touch'),/破裂帧/)
   await click('touch');await shot('fracture-playback-'+id)
   if(dev){
    const g=await inspect()
    const first=await p.evaluate(()=>window.proofWorld.tape.findIndex(f=>f.illustration.fracture===7))
    assert.ok(first>0)
    assert.equal(g.at,first)
    assert.ok(g.coil.visible&&g.coil.block)
    assert.ok(g.pose.replayed>0&&g.visual.damage[7]===1)
   }
   await click('exit')
   await click('wearToggle')
   await click('retry')
   await pull()
   await $('touch').filter({hasText:'板件接触'}).waitFor({state:'visible',timeout:2500})
   assert.ok(await $('retry').isHidden())
   assert.equal(await $('life').getAttribute('value'),'100')
   await click('wearToggle')
   await click('restore')
   console.log('wood, damage, switch',id)
  }
  assert.equal(errors.length,0)
 }catch(e){await p.screenshot({path:'work/range/err-draw-contact-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
