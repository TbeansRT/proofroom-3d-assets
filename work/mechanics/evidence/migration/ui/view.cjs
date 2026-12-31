const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict'),{createHash}=require('node:crypto')
const {pathToFileURL}=require('node:url')
const {chromium}=require(path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'))
const mech=path.resolve(__dirname,'../../..'), src=path.join(mech,'studio')
const dir=fs.mkdtempSync(path.join(__dirname,'view-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'))
const out=n=>path.join(dir,n),read=f=>fs.readFileSync(f,'utf8'),sha=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex')
process.env.TEMP=process.env.TMP=dir
console.log(dir)
const names=['index.html','style.css','panel.mjs','icons.mjs','view.mjs','session.mjs'],sources={}
for(const name of names) sources[name]=sha(path.join(src,name))
const bp=path.join(mech,'migration/blueprints/C049.json')
sources.blueprint=sha(bp)
sources.fixture=sha(path.join(__dirname,'init.mjs'))
const code=cp.execFileSync(path.join(mech,'../build/esbuild.exe'),['init.mjs','--bundle','--target=chrome116','--format=iife','--charset=utf8','--minify','--define:__DEV__=false','--define:__TEST_HASH__='+JSON.stringify(sources.blueprint)],{cwd:__dirname,encoding:'utf8',windowsHide:true,maxBuffer:96e6})
const html=read(path.join(src,'index.html')).replace('/*STYLES*/',()=>read(path.join(src,'style.css'))).replace('/*ENTRY*/',()=>code.replace(/<\/script/gi,'<\\/script'))
const digest=createHash('sha256').update(html).digest('hex'),file=path.join(__dirname,digest.slice(0,12)+'.html')
if(!fs.existsSync(file)) fs.writeFileSync(file,html)
const report={fixture:'One createLab snapshot. Real game design. No steps, no edits to body state.',sources,sha:digest,file,sessions:{},failures:[]}
const save=()=>fs.writeFileSync(out('report.json'),JSON.stringify(report,null,2))
async function run(browser,width,height){
  const touch=width<=900, key=width+'x'+height,s=report.sessions[key]={requests:[],errors:[],checks:[]}
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,offline:true,serviceWorkers:'block',deviceScaleFactor:1})
  const p=await ctx.newPage()
  p.setDefaultTimeout(5000)
  p.on('pageerror',e=>{console.log(e.message.slice(0,250));s.errors.push(e.message)})
  p.on('console',m=>{if(m.type()==='error'||m.type()==='warning'){console.log(m.type(),m.text().slice(0,300));if(m.type()==='error')s.errors.push(m.text())}})
  p.on('request',req=>{if(!req.url().startsWith('data:'))s.requests.push(req.url())})
  const cd=await ctx.newCDPSession(p)
  await cd.send('Network.enable')
  await cd.send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0})
  const hit=sel=>p.locator(sel)[touch?'tap':'click']()
  const shot=async name=>{await p.waitForTimeout(130);await p.screenshot({path:out(key+'-'+name+'.png')})}
  const opt=async name=>{await hit('#view');await hit('[data-opt="'+name+'"]')}
  const menu=async()=>{if(touch)await hit('#parts')}
  try{
    await p.goto(pathToFileURL(file).href)
    await p.locator('#boot').waitFor({state:'hidden',timeout:12000})
    await p.waitForTimeout(450)
    await p.evaluate(()=>{window.trace=[];for(const evt of ['pointerdown','pointerup','pointercancel','click','lostpointercapture']) document.addEventListener(evt,e=>window.trace.push([evt,e.pointerId,e.target.id,e.target.tagName,Math.round(e.clientX),Math.round(e.clientY),Math.round(performance.now())]),true)})
    const raw=async label=>{
      const src=await p.evaluate(()=>{testing.update({});return document.getElementById('scene').toDataURL()})
      const file=out(key+'-raw-'+label+'.png')
      fs.writeFileSync(file,Buffer.from(src.split(',')[1],'base64'))
      return sha(file)
    }
    s.rawInitial=await raw('home')
    await shot('home')
    await p.evaluate(()=>testing.preview())
    await hit('#library');await shot('library');await hit('#close')
    await hit('#xray');await shot('xray');await hit('#xray')
    await opt('front');await shot('front')
    await opt('top');await shot('top')
    await opt('angle');await shot('angle')
    await opt('home');s.rawReset=await raw('again');await shot('again')
    const sample=()=>p.evaluate(()=>{
      const src=document.getElementById('scene'), bounds=src.getBoundingClientRect()
      const copy=document.createElement('canvas')
      copy.width=src.width;copy.height=src.height
      const ctx=copy.getContext('2d',{willReadFrequently:true})
      testing.update({})
      ctx.drawImage(src,0,0)
      const {width:w,height:h}=copy,data=ctx.getImageData(0,0,w,h).data
      let l=w,r=-1,t=h,b=-1,total=0,near=0,x=0,y=0
      for(let i=3;i<data.length;i+=4)if(data[i]>136){
        const X=(i>>2)%w,Y=Math.floor((i>>2)/w)
        l=Math.min(l,X);r=Math.max(r,X);t=Math.min(t,Y);b=Math.max(b,Y);total++
        const score=1/(.001+Math.hypot(X/w-.465,Y/h-.511))
        if(score>near){near=score;x=X;y=Y}
      }
      return {l,r,t,b,w,h,total,x:bounds.left+x+.5,y:bounds.top+y+.5}
    })
    const touchEvent=(type,pts=[])=>cd.send('Input.dispatchTouchEvent',{type,touchPoints:pts})
    const drag=async({x,y},dx,dy,cancel=false)=>{
      if(touch){
        await touchEvent('touchStart',[{x,y}])
        if(dx||dy)await touchEvent('touchMove',[{x:x+dx,y:y+dy}])
        await touchEvent(cancel?'touchCancel':'touchEnd')
      }else{
        await p.mouse.move(x,y)
        await p.mouse.down()
        if(dx||dy)await p.mouse.move(x+dx,y+dy,{steps:3})
        if(cancel)await p.evaluate(()=>dispatchEvent(new Event('blur')))
        await p.mouse.up()
      }
      await p.waitForTimeout(70)
    }
    const commands=()=>p.evaluate(()=>testing.queue())
    const home=s.home=await sample()
    assert.ok((home.r-home.l)/home.w>.87&&home.l>1&&home.t>1&&home.b<home.h-1&&home.r<home.w-1)
    s.checks.push('主体占宽且不裁边')
    s.match={canvas:s.rawInitial===s.rawReset,screen:sha(out(key+'-home.png'))===sha(out(key+'-again.png'))}
    if(!s.match.canvas||!s.match.screen) report.failures.push([key,'全景同帧图像不同',s.match])
    s.checks.push('四视图切换回到同一帧')
    await drag(home,34,-18)
    const first=await commands()
    assert.equal(first[0].type,'grab')
    assert.equal(first.at(-1).type,'letGo')
    assert.ok(first.slice(1,-1).some(c=>c.type==='move'))
    assert.ok(first.every(c=>c.key===first[0].key))
    const {p:origin,q}=await p.evaluate(id=>testing.initial.parts.find(p=>p.id===id),first[0].id)
    const cross=(u,v)=>[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]]
    const {point,target}=first[0],tmp=cross(q,point),other=cross(q,tmp)
    s.hitError=Math.hypot(...origin.map((x,i)=>x+point[i]+2*(q[3]*tmp[i]+other[i])-target[i]))
    assert.ok(s.hitError<1e-8)
    s.checks.push('命中同一点的局部和世界坐标','拖动和释放')
    await shot('pick')
    const picked=s.picked=await sample()
    assert.deepEqual([picked.l,picked.r,picked.t,picked.b],[home.l,home.r,home.t,home.b])
    s.checks.push('拖动不动镜头')
    await drag(home,-31,30,true)
    const cancel=(await commands()).slice(first.length)
    assert.equal(cancel.filter(c=>c.type==='letGo').length,1)
    assert.equal(cancel.at(-1).type,'letGo')
    s.checks.push('撤销只释放一次')
    await p.evaluate(()=>testing.update({historical:true}))
    await drag(home,40,0)
    assert.equal((await commands()).length,first.length+cancel.length)
    s.checks.push('回看只选件')
    await p.evaluate(()=>testing.update({historical:false}))
    await drag({x:home.x,y:home.y-home.h*.24},32,-17)
    s.orbit=await sample()
    assert.notEqual(s.orbit.total,picked.total)
    await opt('home')
    if(touch){
      const a={x:home.x,y:home.y,id:1}, b={x:home.x+70,y:home.y-15,id:2}
      await touchEvent('touchStart',[a])
      await touchEvent('touchStart',[a,b])
      await touchEvent('touchMove',[{...a,x:a.x-38},{...b,x:b.x+42}])
      await touchEvent('touchEnd')
      await p.waitForTimeout(100)
      assert.deepEqual((await commands()).slice(first.length+cancel.length).map(c=>c.type),['grab','letGo'])
      s.checks.push('切至双指缩放前撤掉抓取')
    }else{
      await p.mouse.move(home.x,home.y)
      await p.mouse.wheel(0,-420)
      await p.waitForTimeout(100)
    }
    s.zoom=await sample()
    assert.ok(s.zoom.total>1.2*picked.total)
    s.checks.push('旋转和缩放')
    await opt('home')
    const reset=await sample()
    assert.deepEqual(reset,picked)
    s.checks.push('手势后恢复镜头')
    await menu();await p.fill('#search','A2');await hit('[data-part="A2"]');await hit('#focus')
    await shot('focus')
    await menu();await hit('#isolate');await shot('isolate')
    await menu();await hit('#isolate');await opt('home')
    assert.deepEqual(await p.evaluate(()=>testing.read()),await p.evaluate(()=>testing.initial))
    s.checks.push('只读快照')
    if(width===1440||width===320){
      await hit('#save')
      const saved=await p.evaluate(()=>{
        const keys=Object.keys(localStorage)
        const raw=localStorage.getItem(keys[0])
        const {hash,save}=JSON.parse(raw)
        return {keys,hash,bytes:new Blob([raw]).size,designIncluded:!!save.design}
      })
      assert.deepEqual(saved.keys,['mechanics.studio.v1.C049'])
      assert.equal(saved.hash,sources.blueprint)
      assert.ok(saved.bytes<200000&&!saved.designIncluded)
      s.storage=saved
      s.checks.push('真实蓝图本地保存')
      await hit('#files');await hit('[data-opt="load"]')
      await p.waitForFunction(()=>window.calls.some(c=>c[0]==='loaded'&&c[1]==='A2'&&c[2]),null,{timeout:15000})
      s.checks.push('浏览器读取完整检查帧')
      await hit('#files')
      const loaded=p.waitForEvent('download',{timeout:20000})
      await hit('[data-opt="exportFile"]')
      const download=await loaded
      const json=out(key+'-record.json')
      await download.saveAs(json)
      const full=JSON.parse(read(json))
      assert.ok(full.save.design.parts.length>=35&&full.hash===sources.blueprint)
      assert.equal(full.save.checkpoint.tick,0)
      s.exported={bytes:fs.statSync(json).size,sha:sha(json),name:download.suggestedFilename()}
      s.checks.push('导出含全蓝图')
      await hit('#files')
      const chooser=p.waitForEvent('filechooser')
      await hit('[data-opt="importFile"]')
      await (await chooser).setFiles(json)
      await p.waitForFunction(()=>window.calls.some(c=>c[0]==='imported'&&c[1]==='A2'&&c[2]),null,{timeout:15000})
      s.checks.push('浏览器导入同一检查帧')
    }
    s.calls=await p.evaluate(()=>window.calls)
    await p.evaluate(()=>testing.end())
    assert.deepEqual(s.errors,[])
    assert.ok(s.requests.every(r=>r.startsWith('file:')))
  }catch(e){console.log(e.message.slice(0,350));report.failures.push([key,e.stack.slice(0,800)]);await shot('failure')}
  finally{s.trace=await p.evaluate(()=>window.trace);await ctx.close();save();console.log(key,s.checks)}
}
;(async()=>{
  const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-background-networking','--no-first-run','--enable-unsafe-swiftshader']})
  try{for(const size of [[1440,900],[320,568]])await run(browser,...size)}finally{await browser.close();save()}
  if(report.failures.length)process.exitCode=1
})().catch(e=>{console.error(e);process.exitCode=1})