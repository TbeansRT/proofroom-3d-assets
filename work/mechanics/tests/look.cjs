const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),{pathToFileURL}=require('url')
const dir=path.resolve(__dirname,'../evidence')
;(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true})
 try{
   const page=await browser.newPage({viewport:{width:+process.argv[2]||1366,height:+process.argv[3]||820}})
   page.on('pageerror',e=>console.log('ERROR',e.message,e.stack?.slice(0,380)))
   page.on('console',e=>{if(e.type()==='warning'||e.type()==='error')console.log(e.text().slice(0,180))})
   await page.context().setOffline(true)
   await page.goto(pathToFileURL(path.join(dir,'dev.html')).href)
   await page.waitForSelector('#boot[hidden]',{state:'attached',timeout:6000}).catch(async()=>console.log(await page.locator('#boot').textContent()))
   for(const n of process.argv.slice(4)){
    if(n!=='0'){await page.evaluate(n=>window.testBench.change(+n),n)}
    await page.waitForTimeout(240)
    await page.screenshot({path:path.join(dir,'shot-'+process.argv[2]+'-'+n+'.png')})
    console.log(await page.evaluate(()=>[document.querySelector('#sceneTitle').innerText,document.querySelector('.scroll').scrollHeight,document.querySelector('.scroll').clientHeight]))
   }
 }finally{await browser.close()}
})()