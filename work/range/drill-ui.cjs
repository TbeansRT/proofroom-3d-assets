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
  const drag=async(x,y,a,b)=>{
   await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(a,b,{steps:4});await p.mouse.up()
  }
  await click('wearToggle')
  for(const hole of [0,.14,.43]){
   await click('design');await click('basePlan');await click('persp');await click('right')
   const r=await $('layer').boundingBox()
   const mag=r.width/Math.max(11.78,5.2*r.width/r.height)
   const u=r.x+r.width/2,w=r.y+r.height/2
   const a=u+2.208*mag,z=w-(.91*Math.cos(.319)-.009)*mag
   await click('newPlate')
   for(const [x,y] of [[-.54,-.55],[.54,-.55],[.54,.55],[-.54,.55]])await p.mouse.click(a+x*mag,z+y*mag)
   await click('newPlate')
   assert.equal(await txt('chosen'),'板件 1')
   if(hole){
    await click('drill')
    await drag(a,z,a+hole*mag,z)
    assert.match(await txt('tip'),/圆孔 1/)
   }
   await f.locator('button[data-material=wood]').click()
   await $('depthValue').evaluate(e=>{e.value=25;e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'))})
   await click('top');await p.mouse.move(u,w);await p.mouse.wheel(0,670);await pause(200)
   const unit=mag*Math.exp(-.67),ax=u+unit*2.208
   await drag(ax,w,ax,w-3.576*unit)
   await click('lockDraft');await click('remove')
   assert.notEqual(await txt('chosen'),'板件 1')
   await click('fromSaved')
   assert.equal(await $('selection').locator('button').count(),8)
   await click('try')
   if(!inline){
    const panel=await p.evaluate(()=>JSON.parse(localStorage.getItem('proofroom-physics-v3')).plans[0].items[7])
    console.log('drawn',panel.pos,panel.depth,panel.holes)
    assert.ok(Math.abs(panel.pos[2]+3.576)<.04)
    assert.equal(panel.holes.length,hole?1:0)
    assert.equal(panel.depth,.25)
    await p.reload();await $('loading').waitFor({state:'hidden'})
   }
   await click('outside')
   if(await $('markers').getAttribute('aria-pressed')!=='true')await click('markers')
   await click('persp');await click('top');await click('part1')
   const v=await $('viewer').boundingBox(),scale=v.width/Math.max(11.78,5.2*v.width/v.height)
   const cx=v.x+v.width/2,cy=v.y+v.height/2
   const button=await middle($('releasePin'))
   await p.mouse.click(...button);await pause(220)
   const [x,y]=await middle(pin(1))
   await p.mouse.move(x,y);await p.mouse.down()
   await p.mouse.move(x,y-scale*.377,{steps:7})
   await pause(550)
   console.log(hole,await txt('inspect'),await txt('rangeLabel'),await txt('gesture'))
   if(dev){
    const s=await inspect()
    console.log(s.pose.motion.seat,s.boards[0],s.visual.showMag)
    if(hole>.3)assert.ok(s.pose.motion.seat>.33)
    else assert.ok(s.pose.motion.seat>.16&&s.pose.motion.seat<.25&&s.boards.length)
   }
   await p.mouse.up();await pause(470)
   if(hole>.3){
    await $('time').evaluate(e=>{e.value=Math.floor(e.max*.50);e.dispatchEvent(new Event('input'))})
   }else{
    await $('touch').filter({hasText:'板件接触'}).click()
    assert.match(await txt('inspect'),/板件 1 与弹匣接触/)
   }
   if(dev)console.log('scrub', (await inspect()).pose.played?.seat)
   if(inline)continue
   const pos=[2.208,-.009,-3.576]
   await click('persp');await click('right')
   if(await $('markers').getAttribute('aria-pressed')==='true')await click('markers')
   const shot=async (name,dragX,dragY)=>{
    await click('persp');await click('right')
    const drag=async(button,dx,dy)=>{
     const x=v.x+v.width*.35,y=v.y+v.height*.3
     await p.mouse.move(x,y);await p.mouse.down({button})
     await p.mouse.move(x+dx,y+dy,{steps:4});await p.mouse.up({button})
    }
    const angle=-dragX*.011,pitch=dragY*.011
    const [tx,ty,tz]=pos
    const u=tx*Math.cos(angle)-tz*Math.sin(angle)
    const w=-(tx*Math.sin(angle)+tz*Math.cos(angle))*Math.sin(pitch)+(ty+.91*Math.cos(.319))*Math.cos(pitch)
    await drag('right',dragX,dragY)
    await drag('middle',-u*scale,w*scale)
    const res=Math.min(255,v.height*.54)
    await p.mouse.move(cx,cy)
    await p.mouse.wheel(0,-1000*Math.log(res/scale))
    await p.mouse.move(v.x+20,cy-62);await pause(380)
    const clip={x:cx-229,y:cy-180,width:458,height:360}
    await p.screenshot({path:'work/range/drawn-'+name+'-'+process.argv[2]+'-'+Math.round(100*hole)+'.png',clip})
   }
   if(!inline){
    await shot('front',242,32)
    await shot('side',182,27)
   }
  }
  assert.equal(errors.length,0)
 }catch(e){await p.screenshot({path:'work/range/err-drill-'+process.argv[2]+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
