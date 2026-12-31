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
  const fireReady=()=>f.locator('#compare:enabled').waitFor({timeout:4500})
  const pause=ms=>p.waitForTimeout(ms)
  const drag=async (target,dx,dy=0,ms=290)=>{
   await target.waitFor({state:'visible',timeout:4200})
   const r=await target.boundingBox(),x=r.x+r.width/2,y=r.y+r.height/2
   await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+dx,y+dy,{steps:8})
   await pause(ms)
   if(dev)console.log('drag',dx,(await inspect()).pose.motion.stroke)
   await p.mouse.up()
  }
  const phase=async n=>{if(dev)await $('proofroom').screenshot({path:'work/range/pull-'+n+'.png'})}
  const middle=async el=>{
   await el.waitFor({state:'visible',timeout:4000})
   const r=await el.boundingBox();return {x:r.x+r.width/2,y:r.y+r.height/2}
  }
  const grab=async pt=>{await p.mouse.move(pt.x,pt.y);await p.mouse.down()}
  const to=async (x,y,ms=335)=>{await p.mouse.move(x,y,{steps:9});await pause(ms)}
  const snap=async label=>{if(dev)console.log(label,await txt('state'),await txt('count'),await txt('gesture'),await inspect().then(s=>[s.pose.motion.seat,s.pose.motion.tab,s.visual.carried,s.pose.loose.map(e=>e[0]),s.pose.events]))}
  await click('outside')
  for(const i of [0,1]){
   if(i)await click('m3')
   const cap=i?30:32,dir=i?1:-1
   await drag(pin(0),-217);await fireReady()
   await click('fire');await wait('试射完成')
   const before=+await txt('count');assert.ok(before<cap)
   await click('reload')
   const mag=await middle(pin(1)),fresh=await middle($('sparePin'))
   const scale=(fresh.x-mag.x)/2.14,stepY=(fresh.y-mag.y)/.8
   await click('releasePin');await pause(270)
   await grab(mag);await to(mag.x,mag.y+stepY*1.16)
   await to(mag.x-scale*1.7,mag.y+stepY*.38,485)
   await p.mouse.up();await pause(1100)
   const s=await inspect()
   const item=s.pose.loose.find(e=>e[0]==='mag')
   assert.equal(item[4],before);assert.ok(item[1])
   const frame=await $('viewer').boundingBox()
   const [u,w]=item[5]
   const center={x:frame.x+(1+u)*frame.width/2,y:frame.y+(1-w)*frame.height/2}
   console.log('floor',i,center,item)
   await shot('floor'+i)
   const dy=i?0:-scale*.85
   await grab({x:center.x,y:center.y+dy})
   await to(mag.x,mag.y+stepY*.96+dy)
   await snap('new grab')
   await to(mag.x,mag.y+dy,520)
   await p.mouse.up();await pause(480)
   assert.equal(+await txt('count'),before)
   const post=await inspect();assert.ok(post.visual.locked&&!post.pose.loose.some(e=>e[0]==='mag'))
   console.log('recovered original stock',i,before)
   await click('reload')
  }
  assert.equal(errors.length,0)
 }catch(e){await p.screenshot({path:'work/range/err-pickup-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
