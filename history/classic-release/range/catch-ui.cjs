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
  const pull=async(pt,dy)=>{
   await p.mouse.move(...pt);await p.mouse.down()
   await p.mouse.move(pt[0],pt[1]+dy,{steps:5});await pause(320)
  }
  await click('outside')
  for(const id of [0,1]){
   if(id)await click('m3')
   await click('persp');await click('right');await click('part1')
   const where=await middle(pin(1))
   await pull(where,106)
   assert.match(await txt('gesture'),/已卡住/)
   assert.match(await txt('partTitle'),/卡合\s+承力/)
   await shot('retained-'+id)
   assert.ok(parseInt((await txt('partTitle')).match(/\d+/)[0])>80)
   if(dev){
    const g=await inspect()
    assert.ok(g.pose.motion.overlap>0&&g.pose.motion.padForce>80)
   }
   await p.mouse.up()
   await pause(1000)
   await click('touch')
   assert.match(await txt('partTitle'),/承力/)
   await click('exit')
   await p.mouse.click(...await middle($('releaseMark')))
   await pause(130)
   assert.match(await txt('partTitle'),/未卡住/)
   if(dev){
    const g=await inspect()
    assert.ok(g.pose.motion.overlap===0)
    assert.ok(g.pose.motion.tab>.7)
   }
   await shot('released-'+id)
   if(!id){
    await pull(await middle(pin(1)),98)
    await p.mouse.up()
   }
   await $('count').filter({hasText:/^00$/}).waitFor({state:'visible',timeout:4800})
   if(dev){
    const g=await inspect()
    assert.ok(g.pose.loose.some(item=>item[0]==='mag'))
    assert.ok(!g.visual.locked)
   }
   console.log('unloaded via release button',id,id?'gravity':'drag')
  }
  assert.equal(errors.length,0)
 }catch(e){await p.screenshot({path:'work/range/err-catch-ui-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
