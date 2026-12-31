const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
const path=require('node:path')
const mode=process.argv[2]||'dev'
const file={dev:'debug.html',offline:'../../outputs/样枪试制室-斯登与M3.html',inline:'preview.html'}[mode]
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--force-device-scale-factor=2']})
 try{
  const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true,deviceScaleFactor:2,offline:mode!=='inline'})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message.slice(0,200)))
  const client=await page.context().newCDPSession(page)
  const dispatch=(type,...touchPoints)=>client.send('Input.dispatchTouchEvent',{type,touchPoints})
  const down=(...points)=>dispatch('touchStart',...points),move=(...points)=>dispatch('touchMove',...points),up=()=>dispatch('touchEnd')
  const frame=mode==='inline'?page.frameLocator('iframe'):page
  const loc=s=>frame.locator(s),tap=id=>loc('#'+id).tap()
  const pos=async(s,id=1,fx=.5,fy=.5)=>{
   const r=await loc(s).boundingBox()
   assert(r,s+' hidden')
   return {id,x:r.x+r.width*fx,y:r.y+r.height*fy}
  }
  const pinch=async s=>{
   const a=await pos(s,1,.35,.22),b=await pos(s,2,.65,.22)
   await down(a,b)
   await move({...a,x:a.x-36,y:a.y+12},{...b,x:b.x+36,y:b.y+12})
   await up()
  }
  const status=()=>loc('#triggerState').textContent()
  const view=()=>page.evaluate(()=>window.inspectGame().view)
  page.setDefaultTimeout(4500)
  // The preview frame loads its modules after the host document is ready.
  await page.goto(pathToFileURL(path.resolve(__dirname,file)).href,{waitUntil:'domcontentloaded'})
  await loc('#viewer').waitFor({timeout:25000})
  await loc('#loading').waitFor({state:'hidden',timeout:30000})
  await tap('kar98k');await tap('right')
  await down(await pos('.pin:first-child'))
  const gesture=await loc('#gesture').textContent(),pressed=await status()
  await up()
  console.log('Kar98k',gesture,pressed)
  if(mode==='dev'){
   const before=await view()
   await pinch('#viewer')
   const after=await view()
   console.log('pinch',before.span,after.span,after.mode)
   assert(after.span<before.span*.8&&after.mode===before.mode)
   assert.notDeepEqual(before.position,after.position)
  }
  assert.match(gesture,/抓住|拖动/)
  assert.equal(pressed,'扳机松开')
  const held=async flag=>{
   assert.equal(await loc('#touchTrigger').getAttribute('aria-pressed'),String(flag))
   assert.equal(await status(),flag?'扳机按下':'扳机松开')
  }
  await tap('sten');await tap('right')
  const part=await pos('.pin:first-child'),trigger=await pos('#touchTrigger',2)
  await down(part)
  await down(part,trigger)
  await move({...part,x:part.x-36},trigger)
  await held(true)
  assert(await loc('#gesture').isVisible())
  await up();await held(false)
  assert(await loc('#gesture').isHidden())
  await down(trigger)
  // After release the main marker can cross the screen between CDP calls.
  // The close-up follows it and also supports the opposite finger order.
  await down(trigger,await pos('#detail',1,.61,.3))
  await held(true)
  assert(await loc('#gesture').isVisible())
  await dispatch('touchCancel');await held(false)
  assert(await loc('#gesture').isHidden())
  await down(trigger);await held(true)
  await loc('#proofroom').evaluate(el=>el.ownerDocument.defaultView.dispatchEvent(new Event('blur')))
  await held(false);await up()
  console.log('two-hand, cancel, blur OK')
  const size=async(width,height)=>{
   await page.setViewportSize({width,height})
   await page.waitForTimeout(140)
  }
  const fits=async()=>{
   const panel=await loc('.studio').boundingBox(),viewer=await loc('#viewer').boundingBox(),bar=await loc('.views').boundingBox()
   const {width,height}=page.viewportSize()
   assert(panel.y+panel.height<=height+1&&bar.y+1>=viewer.y+viewer.height,JSON.stringify({panel,viewer,bar,width,height}))
   assert(bar.x>=0&&bar.x+bar.width<=width+1)
   const bad=await loc('#proofroom').evaluate(el=>[...el.querySelectorAll('header button,.views button,.pin')].filter(node=>{
    const r=node.getBoundingClientRect()
    const hit=el.ownerDocument.elementFromPoint(r.x+r.width/2,r.y+r.height/2)
    return r.width&&(r.left<0||r.right>el.clientWidth+1||(node.classList.contains('pin')?hit?.id!=='viewer':!node.contains(hit)))
   }).map(el=>el.id||el.textContent))
   assert.deepEqual(bad,[])
  }
  await size(320,640);await tap('m3');await tap('xray');await tap('mag');await tap('persp')
  await fits()
  await down(await pos('#sparePin'))
  assert(await loc('#gesture').isVisible())
  await up()
  await tap('markers');assert(await loc('#sparePin').isHidden());await tap('markers')
  await tap('in');await tap('out')
  console.log('M3 320 spare, markers, zoom OK')
  await tap('m1911');await tap('persp')
  for(const [w,h] of [[320,568],[390,844],[568,320],[667,375],[844,390],[932,430]]){
   await size(w,h);await fits()
  }
  await tap('help')
  const scroll=await pos('#guide section',1,.5,.8)
  await down(scroll)
  for(let n=1;n<=6;n++)await move({...scroll,y:scroll.y-n*33})
  await page.waitForTimeout(220) // finish the scroll without a fling
  await up()
  assert(await loc('#guide section').evaluate(el=>el.scrollTop>0))
  assert((await loc('#close').boundingBox()).y>=0)
  await tap('close')
  await loc('#guide').waitFor({state:'hidden'})
  console.log('M1911 rotations and guide OK')
  await size(390,844);await tap('design');await tap('right');await tap('newPlate')
  assert(await loc('#touchTrigger').isHidden())
  await pinch('#layer')
  assert.match(await loc('#tip').textContent(),/轮廓 0/)
  for(const [x,y] of [[.2,.3],[.4,.3],[.4,.7]]){
   const pt=await pos('#layer',1,x,y)
   await page.touchscreen.tap(pt.x,pt.y)
  }
  assert.match(await loc('#tip').textContent(),/轮廓 3/)
  await tap('newPlate')
  assert.match(await loc('#tip').textContent(),/板件 1/)
  await tap('undo');await tap('try')
  assert(await loc('#touchTrigger').isVisible())
  console.log('editor pinch, drawing, undo OK')
  await tap('outside');await tap('persp')
  await loc('#releasePin').waitFor({state:'visible'})
  const button=await pos('#releasePin')
  await down(button)
  await move({...button,x:button.x+1,y:button.y+1})
  await loc('#count').filter({hasText:/^00$/}).waitFor()
  if(mode==='dev')await page.waitForFunction(()=>window.inspectGame().pose.loose.some(([kind,hit,,,stock])=>kind==='mag'&&hit&&stock===7))
  await up()
  assert(await loc('#gesture').isHidden())
  console.log('M1911 touch release without dragging OK')
  assert.deepEqual(errors,[])
  console.log(mode,'mobile PASS')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
