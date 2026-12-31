const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),zlib=require('node:zlib')
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url')
const {chromium}=require(path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'))
const dir=fs.mkdtempSync(path.join(__dirname,'idb-'+new Date().toISOString().replace(/[.:]/g,'-')+'-'))
console.log(dir)
const sha=data=>createHash('sha256').update(data).digest('hex')
const archive=fs.readFileSync(path.resolve(process.argv[2]??path.join(__dirname,'offline-2026-12-30T16-29-12-443Z-f08iU6/space-post-release.json')))
const guard=process.argv.includes('--guard')
const script=cp.execFileSync(path.resolve(__dirname,'../../../../build/esbuild.exe'),[guard?'cache-guard.mjs':'cache-page.mjs','--bundle','--format=esm','--target=chrome125','--legal-comments=none','--minify'],{cwd:__dirname,encoding:'utf8',windowsHide:true,maxBuffer:32e6})
const pageFile=path.join(dir,'sample.html')
const html='<meta charset="UTF-8"><script id="archive" type="text/plain" data-build="'+sha(script)+'">'+zlib.gzipSync(archive).toString('base64')+'</script><script type="module">'+script.replace(/<\/script/gi,'<\\/script')+'</script>'
fs.writeFileSync(pageFile,html)
const report={html:sha(html),script:sha(script),archive:sha(archive),errors:[],restores:[]}
const keep=()=>fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2))
;(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--disable-background-networking','--no-first-run']})
  try{
    const context=await browser.newContext({offline:true,serviceWorkers:'block'})
    const open=async()=>{
      const page=await context.newPage()
      page.on('pageerror',error=>{report.errors.push(error.message);keep()})
      page.on('request',r=>{if(/^https?:/.test(r.url()))report.errors.push(r.url())})
      await page.goto(pathToFileURL(pageFile).href)
      await page.waitForFunction(()=>!!(window.probe||window.guards),null,{timeout:9000})
      return page
    }
    let p=await open()
    report.browser=browser.version()
    if(guard){
      for(const game of process.argv.includes('--pulse')?['pulse']:[false,true]){
        const row=await p.evaluate(b=>guards(b),game)
        if(row.error)report.errors.push(row.error)
        report.restores.push(row);keep()
        console.log(game,row.ok.length,row.identical,row.error||row.rows.at(-1))
      }
      await context.close()
      if(report.errors.length)process.exitCode=1
      return
    }
    report.saved=await p.evaluate(()=>probe.save());keep();console.log('stored',report.saved)
    await p.close()
    for(const t of [4,151]){
      p=await open()
      const ret=await p.evaluate(t=>probe.restore(t),t)
      report.restores.push(ret);keep()
      if(!ret.rows.every(row=>row.frame&&row.parts&&row.save))report.errors.push('mismatch at '+t)
      console.log(t,'cache',ret.cached,'replay',ret.replayMs,ret.valid,report.errors)
      await p.close()
    }
    await context.close()
  }catch(e){report.errors.push(e.stack.slice(0,900));console.error(report.errors)}
  finally{keep();await browser.close()}
  if(report.errors.length)process.exitCode=1
})()
