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
  for(const id of [0,1]){
   const items=Array.from({length:7},()=>({pos:[0,0,0],size:1,depth:1}))
   items[6].pos[0]=2.5
   const opts={id,plans:[0,1].map(()=>({items,capacity:id?30:32,mode:0})),wearEnabled:false,revision:5}
   if(inline){
    await $('proofroom').evaluate((_,opts)=>window.dispatchEvent(new CustomEvent('openai:set_globals',{detail:{globals:{widgetState:{privateContent:opts}}}})),opts)
    await click('outside')
   }else{
    await p.evaluate(opts=>localStorage.setItem('proofroom-physics-v3',JSON.stringify(opts)),opts)
    await p.reload();await $('loading').waitFor({state:'hidden'})
   }
   await click('persp');await click('right');await click('part1')
   await $('count').filter({hasText:/^00$/}).waitFor({state:'visible',timeout:4500})
   if(!await $('sparePin').isVisible())await click('mag')
   assert.equal(await txt('partTitle'),'无弹匣')
   if(dev){
    const g=await inspect()
    assert.equal(g.pose.motion.lateral,2.5)
    assert.equal(g.pose.motion.padForce,0)
    assert.ok(g.pose.loose.some(p=>p[0]==='mag'&&p[4]===(id?30:32)))
   }
   const [x,y]=await middle($('socketMark')),[sx,sy]=await middle($('sparePin'))
   assert.ok(x<sx-30)
   await shot('disjoint-'+id)
   await p.mouse.move(sx,sy);await p.mouse.down()
   const near=x+(id?1:-1)
   await p.mouse.move(near,y+59,{steps:6});await pause(265)
   await p.mouse.move(near,y,{steps:7});await pause(420)
   assert.match(await txt('gesture'),/已卡住/)
   await p.mouse.up();await pause(260)
   assert.equal(+await txt('count'),id?30:32)
   assert.match(await txt('partTitle'),/卡合/)
   assert.ok(Math.abs((await middle(pin(1)))[0]-x)<8)
   console.log('edited tray falls away and fresh tray returns to the fixed housing',id)
  }
  assert.equal(errors.length,0)
 }catch(e){await p.screenshot({path:'work/range/err-disjoint-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
