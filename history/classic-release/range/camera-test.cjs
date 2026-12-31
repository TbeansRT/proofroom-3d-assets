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
  const drag=async([x,y],dx,dy,button='left')=>{
   await p.mouse.move(x,y);await p.mouse.down({button});await p.mouse.move(x+dx,y+dy,{steps:5});await p.mouse.up({button})
  }
  const view=async()=>p.evaluate(()=>window.inspectGame().view)
  const failures=[]
  const compare=(a,b,name)=>{
   if(JSON.stringify(a)!==JSON.stringify(b)){
    console.log('camera changed',name,JSON.stringify(a),JSON.stringify(b))
    failures.push(name)
   }
  }
  const empty=async()=>{
   const r=await $('viewer').boundingBox()
   return [r.x+r.width*.17,r.y+r.height*.22]
  }
  await click('outside')
  for(const id of [0,1]){
   if(id)await click('m3')
   await click('right');await click('in')
   await drag(await empty(),19,23)
   const free=await view()
   await click('mag');compare(free,await view(),'show spare')
   await click('mag');compare(free,await view(),'hide spare')
   for(const key of ['xray','design','try','outside']){await click(key);compare(free,await view(),key)}
   await click('xray');await click('section')
   const local=await view()
   await drag(await empty(),2,2)
   const moved=await view()
   compare(local.span,moved.span,'local orbit scale')
   if(Math.hypot(...moved.position.map((v,k)=>v-local.position[k]))>1)failures.push('local orbit center')
   await click('outside');await click('persp')
   const pre=await view()
   await drag(await middle(pin(0)),25,7,'right')
   const rotated=await view()
   if(!(await $('mouseHint').textContent()).includes('空格'))failures.push('right orbit dropped model')
   if(rotated.mode!=='free')failures.push('right orbit failed')
   compare(pre.span,rotated.span,'right drag zoom')
   if(failures.length)break
   const anchor=await empty()
   await drag(anchor,22,15,'middle')
   const panned=await view()
   assert.notDeepEqual(panned.position,rotated.position)
   assert.deepEqual(panned.rotation,rotated.rotation)
   await click('left');compare(panned.span,(await view()).span,'preset zoom')
   await click('right');compare(panned.span,(await view()).span,'preset zoom')
   await click('persp');await click('in');await pause(140)
   const before=await view()
   await click('part1')
   const button=await $('releasePin').isVisible()?'releasePin':'releaseMark'
   await p.mouse.click(...await middle($(button)));await pause(200)
   const where=await middle(pin(1))
   await drag(where,id?0:-86,id?125:-78);await pause(450)
   assert.equal(+await txt('count'),0)
   compare(before,await view(),'auto spare after extraction')
   await $('sparePin').waitFor({state:'visible'})
   await drag(await empty(),7,7);await $('sparePin').waitFor({state:'visible'})
   const latest=await view()
   await click('wearToggle');compare(latest,await view(),'wear setting')
   await click('wearToggle');await click('mag')
   console.log('view preserved',id,latest)
  }
  assert.deepEqual(failures,[])
  assert.equal(errors.length,0)
 }catch(e){await p.screenshot({path:'work/range/err-camera-test-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
