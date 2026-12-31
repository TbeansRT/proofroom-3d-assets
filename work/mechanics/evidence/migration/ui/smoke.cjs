// node evidence/migration/ui/smoke.cjs path/to/workbench.html [assetId ...]
// Compare against the actual embedded blueprints. Only the public UI drives the session.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {gunzipSync}=require('node:zlib'),{pathToFileURL}=require('node:url'),{createHash}=require('node:crypto')
const {chromium}=require(path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'))
const file=path.resolve(process.argv[2]||path.join(__dirname,'../studio.html'))
const dir=fs.mkdtempSync(path.join(__dirname,'smoke-'))
const hash=()=>createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const report={file,hash:hash(),assets:[],errors:[]}
function catalog(){
  const encoded=fs.readFileSync(file,'utf8').match(/<script id="catalog"[^>]*>(.*?)<\/script>/s)[1]
  return JSON.parse(encoded).map(({data})=>{
    const d=JSON.parse(gunzipSync(Buffer.from(data,'base64')))
    return {id:d.id,name:d.name,parts:d.parts.filter(p=>p.mount).map(p=>[p.id,p.name]),
      fire:!!d.controls?.length,hold:!!d.fixture,relay:!!d.fixture?.relay,pads:d.fixture?.pads?.length||0}
  })
}
console.log(dir)
const all=catalog(),ids=process.argv.slice(3)
const targets=ids.length?ids.map(id=>{const d=all.find(m=>m.id===id);assert(d,'枪库没有 '+id);return d}):all
;(async()=>{
  const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-background-networking','--no-first-run']})
  try{
    const page=await browser.newPage({offline:true,serviceWorkers:'block',viewport:{width:1440,height:900}})
    page.setDefaultTimeout(10000)
    page.on('pageerror',e=>report.errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text().slice(0,400))})
    page.on('request',r=>{if(/^https?:/i.test(r.url()))report.errors.push(r.url())})
    const el=s=>page.locator(s),click=s=>el(s).click()
    const ready=async d=>{
      await el('#boot').waitFor({state:'hidden',timeout:30000})
      await page.waitForFunction(name=>document.getElementById('model').textContent===name,d.name)
    }
    await page.goto(pathToFileURL(file).href);await ready(all[0])
    await page.evaluate(()=>{
      const boot=document.getElementById('boot')
      window.loadLabels=[]
      new MutationObserver(()=>{if(!boot.hidden)window.loadLabels.push(boot.textContent)}).observe(boot,{childList:true})
    })
    await click('#library')
    const cards=await el('#body [data-opt]').evaluateAll(els=>els.map(e=>[e.dataset.opt,e.querySelector('span').firstChild.textContent,parseInt(e.querySelector('small').textContent)]))
    assert.deepEqual(cards,all.map(d=>[d.id,d.name,d.parts.length]))
    await click('#close')
    let active=all[0].id
    const choose=async d=>{
      if(d.id===active)return
      await click('#library');await el('#body [data-opt]').nth(all.indexOf(d)).click()
      await ready(d);active=d.id
    }
    for(const d of targets){
      await choose(d)
      const parts=await el('#list [data-part]').evaluateAll(els=>els.map(e=>[e.dataset.part,e.querySelector('span').textContent]))
      assert.deepEqual(parts,d.parts)
      await el('#list [data-part]').first().click()
      await page.waitForFunction(name=>document.getElementById('partName').textContent===name,d.parts[0].join(' '))
      await click('#readings')
      const speed=await el('#body dd').nth(1).textContent()
      await click('#close')
      const row={id:d.id,name:d.name,count:parts.length,speed,hold:await el('#hold').isVisible(),fire:await el('#fire').isVisible()}
      row.mode=await el('#status').innerText()
      await click('#record')
      row.relay=await el('#relayInfo').isVisible()
      row.pads=await el('#body [data-pad]').count()
      await click('#close')
      report.assets.push(row);console.log(row)
      if(!Number.isFinite(parseFloat(speed))||!speed.endsWith(' m/s'))report.errors.push(d.id+' 速度读数无效')
      for(const k of ['hold','fire','relay','pads'])if(row[k]!==d[k])report.errors.push(d.id+' '+k+' 与蓝图不符')
      if(d.fire&&!row.mode.includes(d.relay?'测力台架':'普通手力'))report.errors.push(d.id+' 台架工况与蓝图不符')
      if(d===targets[0]){
        await click('#step')
        await page.waitForFunction(()=>document.getElementById('scrub').value==='1')
      }
    }
    await choose(targets[0])
    await page.waitForFunction(()=>document.getElementById('scrub').value==='1')
    report.returnTick=+await el('#scrub').inputValue()
    report.loading=await page.evaluate(()=>window.loadLabels)
    assert.equal(report.returnTick,1)
    assert.deepEqual(report.errors,[])
    report.hashAfter=hash();assert.equal(report.hashAfter,report.hash)
    report.ok=true
  }catch(e){
    report.failure=e.message.slice(0,600)
    console.error(report.failure);process.exitCode=1
  }finally{
    fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2))
    await browser.close()
  }
})()
