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
  await click('design')
  await click('right')
  const [x,y]=await middle($('layer'))
  await click('newPlate')
  for(const [u,w] of [[-115,-48],[115,-48],[115,48],[-115,48]])await p.mouse.click(x+u,y+w)
  assert.match(await txt('tip'),/轮廓 4/)
  await click('top')
  assert.match(await txt('tip'),/轮廓 4/)
  await click('right')
  await click('newPlate')
  assert.equal(await txt('chosen'),'板件 1')
  await click('top')
  await click('drill')
  assert.equal(await $('top').getAttribute('aria-pressed'),'true')
  await click('right')
  assert.match(await txt('drill'),/结束画孔/)
  await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+16,y+3,{steps:4});await p.mouse.up()
  assert.match(await txt('tip'),/圆孔 1/)
  console.log('switching views preserves sketch and never forces a drilling view')
  assert.equal(errors.length,0)
 }catch(e){await p.screenshot({path:'work/range/err-sketch-view-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
