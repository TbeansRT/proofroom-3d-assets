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
   const tryPlate=async(material,dz,wearEnabled=true,top=false,hidden=false)=>{
    const items=Array.from({length:7},()=>({pos:[0,0,0],size:1,depth:1}))
    const x=id?-.49:.43
    items.push({pos:top?[x,dz,0]:[x,0,dz],points:[[-.05,-.34],[.05,-.34],[.05,.34],[-.05,.34]],holes:[],size:1,depth:1,top,hidden,material})
    await p.evaluate(opts=>localStorage.setItem('proofroom-physics-v3',JSON.stringify(opts)),{id,plans:[0,1].map(()=>({items,capacity:id?30:32,mode:0})),wearEnabled,revision:5})
    await p.reload();await $('loading').waitFor({state:'hidden'})
    await click('right');await click('xray')
    const [cx,cy]=await middle(pin(0))
    await p.mouse.move(cx,cy);await p.mouse.down();await p.mouse.move(cx-200,cy,{steps:4})
    await pause(430)
    const pose=dev?(await inspect()).pose.motion:null
    await p.mouse.up()
    await pause(1100)
    console.log(id,material,{dz,wearEnabled,top,hidden},pose?.stroke,await txt('state'),await txt('touch'),await txt('inspect'))
    await shot('test-'+id+'-'+material+'-'+dz+'-'+wearEnabled+'-'+top+'-'+hidden)
    return {touch:await txt('touch'),state:await txt('state'),message:await txt('message'),pose}
   }
   let result=await tryPlate('steel',0)
   if(dev)assert.ok(result.pose.stroke>.28&&result.pose.stroke<.8,'a plate in the gap must block the stroke')
   assert.match(result.touch,/板件/)
   assert.match(result.state+result.message,/板件/)
   await click('touch')
   assert.ok(await $('exit').isVisible())
   assert.match(await txt('inspect'),/板件/)
   result=await tryPlate('steel',.65)
   assert.match(result.state,/可以试射/)
   result=await tryPlate('wood',0,false,true)
   assert.match(result.touch,/板件/)
   assert.ok(await $('retry').isHidden())
   result=await tryPlate('wood',0)
   assert.match(result.state,/板件 1破裂/)
   assert.ok(await $('retry').isVisible())
   result=await tryPlate('wood',0,true,false,true)
   assert.match(result.state,/可以试射/)
  }
  assert.equal(errors.length,0)
 }catch(e){await p.screenshot({path:'work/range/err-obstacle-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
