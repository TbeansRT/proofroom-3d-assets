// Single-use network-independent startup failure. No solver or game instances are modified.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {chromium}=require(path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'))
const {pathToFileURL}=require('node:url'),dir=fs.mkdtempSync(path.join(__dirname,'recovery-'))
const file=path.resolve(process.argv[2]),r={file,errors:[]}
console.log(dir)
;(async()=>{
  const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true})
  const page=await b.newPage({offline:true,viewport:{width:1280,height:800}})
  page.on('pageerror',e=>r.errors.push(e.message))
  const click=id=>page.locator(id).click()
  const ui=()=>page.evaluate(()=>Object.fromEntries(['notice','boot','model','frame','status'].map(k=>[k,document.getElementById(k).innerText])))
  try{
    await page.addInitScript(()=>{
      let first=true
      window.Worker=class extends Worker{
        constructor(url,...args){
          super(first?URL.createObjectURL(new Blob(['throw new Error("Offline Startup Check")'],{type:'text/javascript'})):url,...args)
          first=false
        }
      }
    })
    page.setDefaultTimeout(5000)
    await page.goto(pathToFileURL(file).href)
    await page.locator('#notice').waitFor();r.failure=await ui()
    await click('#reset')
    await page.locator('#boot').waitFor({state:'hidden'})
    await click('#step')
    await page.waitForFunction(()=>+document.getElementById('scrub').value===1)
    r.restarted=await ui()
    await click('#files');await click('[data-opt="load"]')
    await page.waitForFunction(()=>document.getElementById('notice').innerText.includes('还没有保存'))
    r.noSave=await ui()
    await click('#step');await page.waitForFunction(()=>+document.getElementById('scrub').value===2)
    await click('#library');await click('[data-opt="empty"]')
    await page.locator('#boot').waitFor({state:'hidden'})
    await click('#record')
    assert.equal(await page.locator('#relayInfo').count(),0)
    r.bare=await ui()
    r.ok=true
  }catch(e){
    r.failureDetail=e.message.slice(0,220);r.after=await ui()
    process.exitCode=1
  }finally{console.log(r);fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(r,null,2));await b.close()}
})()