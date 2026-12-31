const {chromium}=require('playwright'),{resolve}=require('path'),{pathToFileURL}=require('url'),assert=require('node:assert/strict')
const arg=s=>process.argv.includes(s),dev=arg('dev'),inline=arg('inline')
;(async()=>{
 const b=await chromium.launch({executablePath:arg('edge')?'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe':'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader']})
 const errors=[]
 const p=await b.newPage({viewport:{width:inline?1024:1366,height:945},offline:!inline,hasTouch:true})
 try{
  p.setDefaultTimeout(15000)
  p.setDefaultNavigationTimeout(40000)
  p.on('pageerror',e=>{console.log(e.stack?.slice(0,400));errors.push(e.message)})
  p.on('console',m=>{if(m.type()==='error'){console.log(m.text().slice(0,320));errors.push(m.text())}})
  await p.goto(pathToFileURL(resolve(inline?'work/range/preview.html':dev?'work/range/debug.html':arg('before')?'work/range-before-tray-fit/样枪试制室-斯登与M3.html':'outputs/样枪试制室-斯登与M3.html')).href)
  const f=inline?p.frameLocator('iframe'):p,$=s=>f.locator('#'+s),click=key=>$(key).click(),txt=k=>$(k).textContent()
  await $('loading').waitFor({state:'hidden'})
  const tag=process.argv[2]
  await click('xray');await click('persp');await click('right');await click('part1')
  const v=await $('viewer').boundingBox(),scale=v.width/Math.max(11.78,5.2*v.width/v.height)
  const cx=v.x+v.width/2,cy=v.y+v.height/2
  async function drag(button,dx,dy){
   const x=v.x+v.width*.23,y=v.y+v.height*.3
   await p.mouse.move(x,y);await p.mouse.down({button})
   await p.mouse.move(x+dx,y+dy,{steps:4});await p.mouse.up({button})
  }
  await drag('right',143,0);await drag('middle',1.72*scale,.91*scale)
  await p.mouse.move(cx,cy)
  const resolution=Math.min(138,v.width/4.4)
  await p.mouse.wheel(0,-1000*Math.log(resolution/scale))
  await p.mouse.move(v.x+20,cy-62)
  await p.waitForTimeout(650)
  const clip={x:cx-resolution*2,y:cy-resolution*.56,width:resolution*4,height:resolution*1.34}
  const shotView=mode=>p.screenshot({path:'work/range/t-tray-'+tag+'-'+mode+'.png',clip})
  await shotView('xray')
  if(dev){
   const m=await p.evaluate(()=>window.inspectGame().pose.motion)
   console.log(tag,'tilt',m.twist*180/Math.PI,'seat',m.seat)
   assert.ok(Math.abs(m.twist)<.012&&Math.abs(m.twist)>0)
  }
  await click('outside');await p.waitForTimeout(340)
  await shotView('outer')
  if(!arg('before')){
   await $('rangeLabel').filter({hasText:'偏角 0.47°'}).waitFor({timeout:3000})
   console.log('stock',await txt('rangeLabel'))
   const changeDepth=async value=>{
    await click('design');await $('selection').locator('button').nth(6).click()
    await $('depthValue').evaluate((e,n)=>{
     e.value=String(n);e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'))
    },value)
    await click('try');await click('part1')
   }
   await changeDepth(95)
   await p.waitForTimeout(650)
   await $('rangeLabel').filter({hasText:'偏角 2.21°'}).waitFor({timeout:4000})
   console.log('thinner',await txt('rangeLabel'))
   if(dev){
    const p0=await p.evaluate(()=>window.inspectGame().pose.motion)
    const angle=Math.acos(Math.cos(p0.twist)*Math.cos(p0.sway))*180/Math.PI
    assert.ok((await txt('rangeLabel')).includes(angle.toFixed(2)+'°'))
   }
   await p.waitForTimeout(340);await shotView('thin')
   await changeDepth(105)
   await $('partTitle').filter({hasText:'无弹匣'}).waitFor({timeout:3500})
   assert.equal(+await txt('count'),0)
   assert.ok(!(await txt('rangeLabel')).includes('偏角'))
   await click('restore');await click('part1')
   await $('rangeLabel').filter({hasText:'偏角 0.47°'}).waitFor({timeout:3500})
   if(dev){
    await click('outside');await click('persp');await click('top');await click('mag')
    const r=await $('releasePin').boundingBox()
    await p.mouse.click(r.x+r.width/2,r.y+r.height/2);await p.waitForTimeout(160)
    const {x,y,width,height}=await f.locator('.pin').nth(1).boundingBox()
    const x0=x+width/2,y0=y+height/2
    await p.mouse.move(x0,y0);await p.mouse.down()
    await p.mouse.move(x0+8,y0-scale*.39,{steps:9});await p.waitForTimeout(300)
    await p.mouse.up();await p.waitForTimeout(385)
    const angles=[]
    for(const ratio of [0,.25,.5,.75,1]){
     await $('time').evaluate((e,r)=>{e.value=Math.floor(r*e.max);e.dispatchEvent(new Event('input'))},ratio)
     const g=await p.evaluate(()=>window.inspectGame())
     assert.ok(g.review)
     if(!g.visual.showMag)continue
     const m=g.pose.played
     const angle=(Math.acos(Math.cos(m.sway)*Math.cos(m.twist))*180/Math.PI).toFixed(2)
     assert.ok((await txt('rangeLabel')).includes(angle+'°'))
     angles.push(angle)
    }
    console.log('replay angles',angles)
    assert.ok(new Set(angles).size>1)
    await click('exit')
   }
   for(const width of [1024,736,390,350,320]){
    await p.setViewportSize({width,height:945});await p.waitForTimeout(160)
    assert.ok(await $('rangeLabel').evaluate(e=>e.getBoundingClientRect().right<=innerWidth))
    const gap=await $('partTitle').evaluate(e=>{
     const b=e.parentElement.querySelectorAll('button')
     const mid=el=>{const r=el.getBoundingClientRect();return r.top+r.height/2}
     return Math.abs(mid(b[0])-mid(b[1]))
    })
    if(gap>=1||!dev&&width===350)await $('partTitle').locator('..').screenshot({path:'work/range/readout-'+tag+'-'+width+'.png'})
    assert.ok(gap<1,'button rows '+width+' delta '+gap)
    assert.ok(await $('proofroom').evaluate(e=>e.scrollWidth<=e.clientWidth+1))
   }
  }
  assert.deepEqual(errors,[])
  console.log(tag,'rear view captured')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exit(1)})
