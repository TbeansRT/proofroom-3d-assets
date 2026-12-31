const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const {createHash}=require('node:crypto')
const {chromium}=require(path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'))
const hash=v=>createHash('sha256').update(v).digest('hex')
const local=name=>path.resolve(__dirname,name)
const work=fs.mkdtempSync(local('run-'))
process.env.TMP=process.env.TEMP=work
console.log(work)
async function main(){
  const [mode='--check',...input]=process.argv.slice(2)
  assert(['--check','--stage','--adjusted','--layer','--layer2','--candidate','--common'].includes(mode))
  const staging=mode==='--stage',layer=mode==='--layer'||mode==='--layer2',adjusted=mode==='--adjusted'||layer
  const codes=input.length?input:['C049']
  assert(codes.every(x=>/^[A-Z]\d{3}$/.test(x))&&new Set(codes).size===codes.length)
  const source=execFileSync(local('../../../build/esbuild.exe'),[staging?'read.mjs':'audit.mjs','--bundle','--format=iife','--target=chrome116','--define:__DEV__=false','--legal-comments=none'],{cwd:__dirname,maxBuffer:20e6,encoding:'utf8',windowsHide:true})
  const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'})
  async function open(){
    const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1})
    page.on('pageerror',e=>console.error(e))
    await page.route('**/*',r=>r.abort())
    const html=fs.readFileSync(local('../../../range/index.html'),'utf8')
    await page.setContent(html+'<style>body{margin:0}#viewer{position:fixed;inset:0;width:1280px;height:720px;z-index:20;background:#dfe5e4}</style>')
    await page.addScriptTag({content:source})
    return page
  }
  try{
    for(const code of codes){
      const dst=codes.length===1?work:path.join(work,code)
      fs.mkdirSync(dst,{recursive:true})
      if(staging){
        const capture=await open()
        const text=await capture.evaluate(async code=>JSON.stringify(await globalThis.extract(code)),code)
        const {asset,stock}=JSON.parse(text)
        assert.equal(asset.code,code)
        assert.equal(stock.code,code)
        assert.equal(new Set(asset.parts.map(p=>p.id)).size,asset.parts.length)
        assert(stock.parts.every(g=>g.meshes.length))
        await capture.screenshot({path:path.join(dst,'source.png')})
        await capture.close()
        fs.writeFileSync(path.join(dst,code+'.json'),JSON.stringify(asset))
        fs.writeFileSync(path.join(dst,code+'-stock.json'),JSON.stringify(stock))
      }
      const dir=staging?dst:local('../raw')
      const raw=fs.readFileSync(path.join(dir,code+'.json'),'utf8')
      const stock=fs.readFileSync(path.join(dir,code+'-stock.json'),'utf8')
      const copy=mode==='--candidate'||mode==='--common'?fs.readFileSync(local('../../evidence/migration/geometry/'+code+mode.slice(1)+'.json'),'utf8'):
        adjusted?fs.readFileSync(path.join(dir,code+mode.slice(1)+'.json'),'utf8'):null
      const prior=layer?fs.readFileSync(path.join(dir,code+'-adjusted.json'),'utf8'):null
      const page=await open()
      const result=await page.evaluate(async([a,b,c,d])=>globalThis.audit(JSON.parse(a),JSON.parse(b),JSON.parse(c),JSON.parse(d)),[raw,stock,copy,prior])
      await page.close()
      fs.writeFileSync(path.join(dst,'audit.json'),JSON.stringify({source:hash(source),asset:hash(raw),stock:hash(stock),candidate:copy&&hash(copy),prior:prior&&hash(prior),...result},null,2))
      console.log(code,result.totals,result.views.filter(x=>x.silhouette||x.owners).map(x=>[x.view,x.silhouette,x.owners,x.siSilhouette,x.siOwners]),result.failures,result.joints.filter(j=>j.missingPivot))
      assert.equal(result.totals.bad,0)
      if(code==='C049'){
        assert.equal(result.totals.parts,35)
        assert.equal(result.totals.instances,32)
      }
    }
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
