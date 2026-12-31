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
  if(inline){assert.equal(await $('xray').getAttribute('aria-pressed'),'true');await click('outside')}
  await click('m3')
  await click('part2')
  for(const width of [320,350,390,736,1024]){
   if(inline&&width>1024)continue
   await p.setViewportSize({width,height:920})
   for(const k of ['outside','xray','design','outside']){
    await click(k);await p.waitForTimeout(65)
    const over=await $('proofroom').evaluate(el=>{
     const W=el.getBoundingClientRect()
     return [...el.querySelectorAll('button,select,input')].filter(e=>{const b=e.getBoundingClientRect();return b.width>0&&(b.right>W.right+1||b.left<W.left-1)}).map(e=>e.id||e.textContent)
    })
    if(over.length)console.log('oversize',k,width,over)
    assert.equal(await $('proofroom').evaluate(e=>e.scrollWidth>e.clientWidth+1),false)
   }
  }
  console.log('responsive checks passed')
  assert.equal(errors.length,0)
 }catch(e){await p.screenshot({path:'work/range/err-size-'+(inline?'inline':dev?'dev':'file')+'.png',fullPage:true});throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
