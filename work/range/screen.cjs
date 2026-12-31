const {chromium}=require('playwright'),{resolve}=require('path'),{pathToFileURL}=require('url')
;(async()=>{
 const inline=process.argv.includes('inline'),dev=process.argv.includes('dev')
 const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader']})
 try{
 const p=await b.newPage({viewport:{width:inline?1024:1440,height:900},offline:!inline})
 p.on('pageerror',e=>console.log(e.stack?.slice(0,500)))
 p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,550))})
 p.on('requestfailed',req=>console.log('Failed',req.url().slice(0,160),req.failure()))
 p.on('requestfinished',r=>{if(r.url().startsWith('https://'))console.log('loaded',r.url().slice(0,120),Math.round(r.timing().responseEnd))})
 await p.goto(pathToFileURL(resolve(inline?'work/range/preview.html':dev?'work/range/debug.html':'outputs/样枪试制室-斯登与M3.html')).href,{waitUntil:'domcontentloaded',timeout:65000})
 const f=inline?p.frameLocator('iframe'):p
 const shot=async n=>{await p.waitForTimeout(250);await f.locator('#proofroom').screenshot({path:'work/range/'+(inline?'x':'')+n+'.png'})}
 await f.locator('#loading').waitFor({state:'hidden',timeout:75000})
 await shot('full')
 await f.locator('#m3').click()
 await shot('gm3')
 for(const [w,h] of [[1250,750],[1024,768],[736,820],[350,800]]){
  if(w>1024&&inline)continue
  await p.setViewportSize({width:w,height:h})
  await shot('g'+w)
 }
 }finally{await b.close()}
})()
