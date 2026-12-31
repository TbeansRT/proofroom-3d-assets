const {chromium}=require('playwright'),{resolve}=require('path'),{pathToFileURL}=require('url'),assert=require('node:assert/strict')
const arg=s=>process.argv.includes(s),dev=arg('dev'),inline=arg('inline')
;(async()=>{
 const b=await chromium.launch({executablePath:arg('edge')?'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe':'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader']})
 const errors=[]
 const p=await b.newPage({viewport:{width:inline?1024:1366,height:945},offline:!inline,hasTouch:true})
 try{
  p.setDefaultTimeout(15000)
  p.on('pageerror',e=>{console.log(e.stack?.slice(0,400));errors.push(e.message)})
  p.on('console',m=>{if(m.type()==='error'){console.log(m.text().slice(0,320));errors.push(m.text())}})
  await p.goto(pathToFileURL(resolve(inline?'work/range/preview.html':dev?'work/range/debug.html':'outputs/样枪试制室-斯登与M3.html')).href)
  const f=inline?p.frameLocator('iframe'):p,$=s=>f.locator('#'+s),click=key=>$(key).click(),txt=k=>$(k).textContent()
  const shot=async n=>{if(dev)await $('proofroom').screenshot({path:'work/range/t-'+n+'.png'})}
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
   await click('right');await click('part1')
   assert.equal(await $('releasePin').isVisible(),false)
   assert.equal(await $('releaseMark').isVisible(),true)
   for(const width of [320,390,736,inline?1024:1366]){
    await p.setViewportSize({width,height:945})
    await $('detail').scrollIntoViewIfNeeded()
    await pause(145)
    const ring=await $('releaseMark').boundingBox(),hint=await $('detailHint').boundingBox(),canvas=await $('detail').boundingBox()
    assert.ok(ring.x>canvas.x&&ring.y>canvas.y&&ring.x+ring.width<canvas.x+canvas.width&&ring.y+ring.height<canvas.y+canvas.height)
    assert.ok(ring.x>hint.x+hint.width||ring.y>hint.y+hint.height,'release mark must stay clear of text at '+width)
   }
   await click('xray');await click('section');await click('part1')
   await click('shellHide')
   assert.equal(await $('releasePin').isVisible(),false)
   assert.equal(await $('releaseMark').isVisible(),true)
   await shot('shell-hidden-'+id)
   await click('outside');await click('persp');await click(id?'left':'top')
   await click('part1')
   const button=await middle($('releasePin')),mag=await middle(pin(1))
   await click('markers')
   assert.equal(await $('releasePin').isVisible(),false)
   assert.equal(await $('releaseMark').isVisible(),false)
   await shot('housing-'+id)
   await p.mouse.click(...button)
   await pause(115)
   assert.match(await txt('partTitle'),/未卡住|无弹匣/)
   if(!id){
    await p.mouse.move(...mag);await p.mouse.down();await p.mouse.move(mag[0],mag[1]-150,{steps:6})
    await pause(330);await p.mouse.up()
   }
   await $('count').filter({hasText:/^00$/}).waitFor({state:'visible',timeout:4800})
   await pause(280)
   assert.equal(await $('socketMark').isVisible(),false)
   assert.equal(await txt('partTitle'),'无弹匣')
   await shot('open-'+id)
   await click('markers')
   assert.equal(await $('socketMark').isVisible(),true)
   console.log('single release, shell visibility, direct click and empty housing',id)
  }
  assert.equal(errors.length,0)
 }catch(e){await p.screenshot({path:'work/range/err-housing-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
