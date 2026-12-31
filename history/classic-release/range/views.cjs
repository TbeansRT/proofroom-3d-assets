const {chromium}=require('playwright'),{resolve}=require('path'),{pathToFileURL}=require('url')
;(async()=>{
 const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader']})
 try{
 const p=await b.newPage({viewport:{width:1366,height:910},offline:true})
 p.setDefaultTimeout(4800)
 p.on('pageerror',e=>console.log(e.stack?.slice(0,520)))
 p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,380))})
 const click=k=>p.locator('#'+k).click(),shot=async key=>{await p.waitForTimeout(200);await p.locator('#proofroom').screenshot({path:'work/range/u'+key+'.png'})}
 await p.goto(pathToFileURL(resolve('work/range/debug.html')).href)
 await p.locator('#loading').waitFor({state:'hidden'})
 await shot('first')
 await click('xray');await shot('inside')
 await click('fire');await p.waitForTimeout(1200)
 await click('step2');await shot('track')
 await click('design');await shot('editor')
 await click('m3');await shot('editorM')
 await click('try');await shot('m3see')
 await click('outside')
 for(const w of [1024,736,380,320]){
  await p.setViewportSize({width:w,height:860})
  await shot(w)
  await click('design');await shot(w+'e')
  await click('xray');await shot(w+'x')
  await click('outside')
 }
 }catch(e){await p.screenshot({path:'work/range/v-error.png'});throw e}finally{await b.close()}
})()
