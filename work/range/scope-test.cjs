const {chromium}=require('playwright'),{resolve}=require('path'),{pathToFileURL}=require('url'),assert=require('node:assert/strict')
const arg=s=>process.argv.includes(s),dev=arg('dev'),inline=arg('inline')
;(async()=>{
 const b=await chromium.launch({executablePath:arg('edge')?'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe':'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader']})
 const errors=[]
 const p=await b.newPage({viewport:{width:inline?1024:1120,height:850},offline:!inline})
 try{
  p.setDefaultTimeout(15000)
  p.on('pageerror',e=>{console.log(e.stack?.slice(0,400));errors.push(e.message)})
  p.on('console',m=>{if(m.type()==='error'){console.log(m.text().slice(0,320));errors.push(m.text())}})
  await p.goto(pathToFileURL(resolve(inline?'work/range/preview.html':dev?'work/range/debug.html':'outputs/样枪试制室-斯登与M3.html')).href)
  const f=inline?p.frameLocator('iframe'):p,$=s=>f.locator('#'+s),click=key=>$(key).click(),txt=k=>$(k).textContent()
  const shot=async n=>{if(dev)await $('proofroom').screenshot({path:'work/range/t-'+n+'.png'})}
  const inspect=()=>p.evaluate(()=>window.inspectGame()),wait=s=>$('state').filter({hasText:s}).waitFor({state:'visible'})
  await $('loading').waitFor({state:'hidden'})
  const pull=async()=>{
   const target=f.locator('.pin').first()
   await target.waitFor({state:'visible',timeout:4200})
   const r=await target.boundingBox(),x=r.x+r.width/2,y=r.y+r.height/2
   await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(Math.max(2,x-230),y,{steps:6})
   if(dev)await p.waitForFunction(()=>window.inspectGame().pose.motion.stroke<.03,null,{timeout:4000})
   else await p.waitForTimeout(510)
   await p.waitForTimeout(140)
   await p.mouse.up()
  }
  const trial=async(n,mat,override=false)=>{
   await click('design')
   await f.locator('button[data-material='+mat+']').click()
   if(override){
    await $('weightValue').focus();await p.keyboard.press('ArrowRight')
    assert.equal(await txt('weightOut'),'55%')
   }
   await click('try')
   await pull()
   await wait('可以试射')
   assert.equal(await txt('momentum'),'动量 — / 75')
   if(mat==='wood'){
    await click('slow')
    await p.keyboard.press('Space',{delay:190})
    await click('slow')
    await $('retry').waitFor({state:'visible'})
   }
   await p.waitForTimeout(275)
   const result={model:n,mat,count:await txt('count'),momentum:await txt('momentum'),broken:await $('retry').isVisible(),state:await txt('state'),trial:await txt('number')}
   if(dev){
    const g=await inspect()
    Object.assign(result,{kind:g.kind,events:g.pose.events,ph:g.visual.phase,token:g.visual.counter?.pushed,caught:g.tape.some(([m])=>m.contact>0),end:g.pose.motion.stroke,hit:Math.max(...g.tape.map(([m])=>m.impact)),frames:g.tape.length})
   }
   console.log(JSON.stringify(result))
   assert.equal(+result.count,n?30:32)
   if(mat==='wood'){
    assert.ok(result.broken)
    await click('touch')
    assert.equal(await txt('momentum'),result.momentum)
    assert.match(await txt('inspect'),/扳机松开/)
    assert.equal(await $('step2').getAttribute('aria-pressed'),'true')
    await click('exit')
    assert.match(result.momentum,/^动量 \d+ \/ 75$/)
    assert.match(await txt('inspect'),new RegExp((override?55:54)+'%.*扳机松开'))
    assert.match(result.state+' '+await txt('message'),/动量不足/)
    if(dev){
     assert.equal(result.events,0)
     assert.equal(result.ph,2)
     assert.equal(+result.momentum.split(' ')[1],Math.floor(3*(override?.55:.54)*result.hit))
     assert.ok(result.token)
    }
   }
   if(mat==='steel'){
    assert.equal(result.state,'可以试射')
    await click('slow')
    await p.keyboard.press('Space',{delay:190})
    await click('slow')
    await wait('试射完成')
    assert.equal(+await txt('count'),(n?30:32)-1)
    if(dev){
     const g=await inspect()
     const ids=g.hits.map(h=>h[0])
     assert.deepEqual(ids,Array.from({length:g.pose.events},(_,j)=>j+1))
     assert.equal(g.pose.events,(n?30:32)-Number(await txt('count')))
     for(const [,p,w,down,hit,speed] of g.hits)assert.equal(p,Math.floor(3*w*Math.max(0,hit||speed)))
     console.log('unique contacts',ids.length,'trigger released',g.hits.filter(h=>!h[3]).length)
    }
    console.log('control shot',n,await txt('count'),await txt('momentum'),await txt('state'))
   }
  }
  for(const n of [0,1]){
   if(n)await click('m3')
   await trial(n,'steel')
   await trial(n,'wood')
   if(dev)await trial(n,'wood',true)
  }
  assert.equal(errors.length,0)
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
