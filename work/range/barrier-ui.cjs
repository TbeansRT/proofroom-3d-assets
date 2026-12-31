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
   const pos=id?[1.616,-.52,-.198]:[1.89,0,-.50]
   items.push({pos,points:[[-.012,-.09],[.012,-.09],[.012,.09],[-.012,.09]],holes:[],size:1,depth:.25,top:!id})
   const opts={id,plans:[0,1].map(()=>({items,capacity:id?30:32,mode:0})),wearEnabled:false,revision:5}
   if(inline){
    await $('proofroom').evaluate((_,opts)=>window.dispatchEvent(new CustomEvent('openai:set_globals',{detail:{globals:{widgetState:{privateContent:opts}}}})),opts)
    await click('outside')
   }else{
    await p.evaluate(opts=>localStorage.setItem('proofroom-physics-v3',JSON.stringify(opts)),opts)
    await p.reload();await $('loading').waitFor({state:'hidden'})
   }
   await click('right');await click('part1')
   assert.equal(await $('releasePin').isVisible(),false)
   await p.mouse.click(...await middle($('releaseMark')));await pause(225)
   assert.match(await txt('partTitle'),/卡合/)
   assert.match(await txt('detailHint'),/仍卡合/)
   assert.ok(!(await $('releaseMark').getAttribute('class')||'').includes('pressed'))
   assert.match(await txt('inspect'),/板件 1 与释放钮/)
   const [x,y]=await middle(pin(1))
   await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x,y+98,{steps:7})
   await pause(310)
   assert.match(await txt('gesture'),/已卡住/)
   assert.match(await txt('partTitle'),/卡合\s+承力/)
   await shot('barrier-'+id)
   await p.mouse.up();await pause(700)
   assert.equal(+await txt('count'),id?30:32)
   await click('restore')
   await click('part1')
   await p.mouse.click(...await middle($('releaseMark')));await pause(150)
   assert.match(await txt('partTitle'),/未卡住/)
   console.log('same button, blocked by plate then clear',id)
  }
  assert.equal(errors.length,0)
 }catch(e){await p.screenshot({path:'work/range/err-barrier-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
