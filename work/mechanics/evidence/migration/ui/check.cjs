// Isolated DOM and pointer fixture. Never packaged with the game. No simulated physics claims.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const cp=require('node:child_process'),{pathToFileURL}=require('node:url'),{createHash}=require('node:crypto')
const {chromium}=require(path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'))
const mech=path.resolve(__dirname,'../../..'), src=path.join(mech,'studio')
const dir=fs.mkdtempSync(path.join(__dirname,'dom-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'))
const out=n=>path.join(dir,n),read=f=>fs.readFileSync(f,'utf8'),sha=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex')
process.env.TEMP=process.env.TMP=dir
console.log(dir)
const parts=[...read(path.join(mech,'migration/constraints.md')).split('## STEN')[1].split('## M3')[0].matchAll(/^\| ([A-Z]\d+) ([^|]+?) \|/gm)].map(([,id,name])=>({id,name}))
assert.equal(parts.length,35)
parts.find(p=>p.id==='A3').kind='L'
const names=['index.html','style.css','panel.mjs','icons.mjs'],sources={}
for(const name of names) {
  const source=path.join(src,name)
  fs.copyFileSync(source,out(name))
  assert.equal(sha(source),sha(out(name)))
  sources[name]=sha(source)
}
function fixture(mount,parts) {
  const calls=window.calls=[]
  const ui=window.ui=mount(new Proxy({}, {get:(_,kind)=>(...args)=>{
    const value = args[0]
    calls.push([kind,...args.map(v=>v instanceof File ? v.name : v)])
    if(kind==='select') ui.paint({selected:value})
    if(kind==='remove') ui.paint({detached:[value],pulling:value})
    if(kind==='fit') ui.paint({detached:[]})
    if(kind==='stop') ui.paint({pulling:null})
    if(kind==='seek') ui.paint({tick:value,historical:true})
    if(kind==='branch'||kind==='live') ui.paint({tick:value||217,historical:false})
    if(['wear','isolate','xray','speed','view'].includes(kind)) ui.paint({[kind]:value})
    if(kind==='pin') ui.paint({hasOriginal:true})
    if(kind==='play') ui.paint({playing:value})
    if(kind==='hold') ui.paint({held:value})
  }}))
  const design={id:'C049',name:'斯登 Mk II',parts}
  ui.setCatalog([{id:design.id,name:design.name,count:parts.length}])
  ui.setDesign(design)
  ui.paint({tick:217,min:0,max:217,playing:true,selected:'A1',used:2,stock:6,capacity:8,activations:2,status:'等待操作',hint:'当前已在位',speedMS:4.01,impulse:0.003,
    detail:{mass:.15,speed:.031,spin:.114,kinetic:.1229,impulse:.074,penetration:0,displacement:.32,axes:['自由','约束','约束','接触','约束','约束'],dof:1,source:'独立界面校验'},
    events:[{tick:14,text:'首次接触'},{tick:62,text:'接触分离'}]})
  ui.busy(false)
}
fs.writeFileSync(out('fixture.mjs'),"import {mount} from './panel.mjs';("+fixture.toString()+")(mount,"+JSON.stringify(parts)+")")
const code=cp.execFileSync(path.join(mech,'../build/esbuild.exe'),['fixture.mjs','--bundle','--target=chrome116','--format=iife'],{cwd:dir,encoding:'utf8'})
fs.writeFileSync(out('fixture.html'),read(out('index.html')).replace('/*STYLES*/',()=>read(out('style.css'))).replace('/*ENTRY*/',()=>code))
const report={fixture:'UI input and DOM only',sources,sha:sha(out('fixture.html')),sessions:{},failures:[]}
const save=()=>fs.writeFileSync(out('report.json'),JSON.stringify(report,null,2))
async function run(browser,width,height) {
  const touch=width<=900 || height<=550, key=width+'x'+height
  const s=report.sessions[key]={requests:[],errors:[],checks:[]}
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,offline:true,serviceWorkers:'block',deviceScaleFactor:1})
  const p=await ctx.newPage()
  p.setDefaultTimeout(2400)
  p.on('pageerror',e=>s.errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error') s.errors.push(m.text())})
  p.on('request',req=>s.requests.push(req.url()))
  const cd=await ctx.newCDPSession(p)
  await cd.send('Network.enable')
  await cd.send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0})
  const hit=sel=>p.locator(sel)[touch?'tap':'click']()
  const shot=name=>p.screenshot({path:out(key+'-'+name+'.png')})
  const partsOpen=async()=>{if(touch && !await p.locator('#inspector').isVisible()) await hit('#parts')}
  const last=async(kind,...args)=>{
    assert.deepEqual(await p.evaluate(()=>window.calls.at(-1)),[kind,...args])
    s.checks.push(kind)
  }
  const check=async(name,test)=>{assert.ok(await p.evaluate(test),name);s.checks.push(name)}
  const layout=async name=>{
    const result=await p.evaluate(()=>{
      const shown=[...document.querySelectorAll('header button, #surface button, footer button, #inspector button:not([data-part]),select,input:not(#file)')].filter(el=>el.getClientRects().length && getComputedStyle(el).visibility==='visible')
      const problems=[],coordinates={}
      for(const el of shown){
        const b=el.getBoundingClientRect(), x=b.x+b.width/2,y=b.y+b.height/2
        coordinates[el.id]=[b.x,b.y,b.width,b.height]
        if (b.left<-.01 || b.top<-.01 || b.right>innerWidth+.01 || b.bottom>innerHeight+.01 || el.scrollWidth>el.clientWidth+1 && !el.matches('select,input')) problems.push(el.id+' overflow')
        if(!document.querySelector('#inspector.open') || el.closest('aside')){
          if(!el.contains(document.elementFromPoint(x,y)))problems.push(el.id+' blocked')
        }
      }
      const scene=document.querySelector('#scene').getBoundingClientRect()
      return {problems,coordinates,scene:[scene.width,scene.height]}
    })
    s[name]=result
    if(result.problems.length)report.failures.push([key,name,result.problems])
    else s.checks.push(name)
  }
  try{
    await p.goto(pathToFileURL(out('fixture.html')).href)
    await p.locator('#boot').waitFor({state:'hidden'})
    await shot('entry');await layout('entry')
    await check('35 个编号',()=>document.querySelectorAll('[data-part]').length===35)
    await hit('#library');await hit('button[data-opt]');await last('choose','C049')
    await hit('#wear');await last('wear',true)
    await hit('#hold');await last('hold',false)
    await hit('#xray');await last('xray',true)
    await hit('#view');await hit('[data-opt="top"]');await last('view','top')
    await partsOpen();await shot('parts');await layout('parts')
    await p.fill('#search','e12')
    await check('英文编号忽略大小写',()=>document.querySelectorAll('[data-part]:not([hidden])').length===1)
    await check('过滤不显示旧件操作',()=>document.getElementById('selection').hidden)
    await hit('[data-part="E12"]');await last('select','E12')
    await hit('#readings');await check('读数',()=>document.querySelector('#body').textContent.includes('0.074 N s'))
    await shot('readings');await hit('#close')
    await hit('#focus');await last('focus','E12')
    await partsOpen();await hit('#isolate');await last('isolate',true)
    await partsOpen();await hit('#remove');await last('remove','E12')
    await layout('pulling');await shot('pulling');await hit('#stop');await last('stop')
    await partsOpen();await p.selectOption('#filter','loose')
    await hit('#fit');await last('fit','E12')
    await partsOpen();await check('筛选隐藏操作',()=>document.getElementById('selection').hidden)
    await p.selectOption('#filter','');await p.fill('#search','机身')
    await hit('[data-part="A1"]');await last('select','A1')
    await p.locator('#search').focus();await p.keyboard.press('Space')
    await check('搜索空格不试射',()=>!window.calls.some(([key])=>key==='fire'))
    if(touch)await hit('#closeParts')
    await p.evaluate(()=>document.activeElement.blur())
    const f=await p.locator('#fire').boundingBox(),point={x:f.x+f.width/2,y:f.y+f.height/2}
    if(touch)await cd.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]})
    else {await p.mouse.move(point.x,point.y);await p.mouse.down()}
    await p.keyboard.down('Space');await p.keyboard.down('Space')
    await p.waitForFunction(()=>window.calls.filter(([k])=>k==='fire').length>=2)
    await p.keyboard.up('Space')
    if(touch)await cd.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]})
    else {await p.mouse.move(1,1);await p.mouse.up()}
    await p.waitForFunction(()=>window.calls.filter(([k])=>k==='fire').length>=4)
    await check('并行输入撤销各一次',()=>{
      const a=window.calls.filter(([key])=>key==='fire')
      return a.length===4 && a[0][1] && a[1][1] && !a[2][1] && !a[3][1] && a[1][2]==='space' && a[2][2]==='space' && a[0][2]===a[3][2]
    })
    await hit('#pause');await last('play',false)
    await hit('#step');await last('step')
    await p.selectOption('#speed','.5');await last('speed',.5)
    await hit('#save');await last('save')
    await hit('#files');await hit('[data-opt="load"]');await last('load')
    await hit('#files');await hit('[data-opt="exportFile"]');await last('exportFile')
    await hit('#files')
    const chooser = p.waitForEvent('filechooser',{timeout:2500})
    await hit('[data-opt="importFile"]')
    await (await chooser).setFiles({name:'记录.json',mimeType:'application/json',buffer:Buffer.from('{}')})
    await last('importFile','记录.json')
    await hit('#record');await hit('#pin');await last('pin')
    await hit('#record');await hit('#original');await last('original')
    await hit('#record');await shot('record');await hit('[data-tick="62"]');await last('seek',62)
    await layout('review');await shot('review')
    await check('回看阻止输入',()=>['fire','wear','hold','fit','remove'].every(id=>document.getElementById(id).disabled))
    assert.deepEqual(s.entry.coordinates.scrub,s.review.coordinates.scrub)
    s.checks.push('回看前后滑杆位置及宽度不变')
    await hit('#previous');await last('previous')
    await hit('#next');await last('next')
    await hit('#save');await last('save')
    await hit('#branch');await last('branch',62)
    await hit('#record');await hit('[data-tick="14"]');await hit('#live');await last('live')
    await hit('#reset');await last('reset')
    await partsOpen()
    await p.fill('#search','A3')
    await hit('[data-part="A3"]')
    await check('独立接触件可双向',()=>!document.getElementById('remove').disabled && !document.getElementById('fit').disabled)
    await p.evaluate(()=>window.ui.paint({selected:'B1',blocked:'B1',detached:['B1']}))
    await check('受阻后可双向重试',()=>!document.getElementById('remove').disabled && !document.getElementById('fit').disabled)
    await p.evaluate(()=>window.ui.paint({selected:'extra',blocked:null,detached:[]}))
    await check('额外活动件可检查不显示拆装',()=>document.getElementById('remove').hidden && document.getElementById('fit').hidden && !document.getElementById('selection').hidden)
    if(touch)await hit('#closeParts')
    await hit('#help');await hit('#close')
    await check('中点检查',()=>!document.body.innerText.includes('·'))
    s.calls=await p.evaluate(()=>window.calls)
    assert.deepEqual(s.errors,[])
    assert.ok(s.requests.every(r=>r.startsWith('file:///')))
  }catch(e){
    report.failures.push([key,e.stack])
    await shot('failure')
  }finally{await ctx.close();save();console.log(key,s.checks.length,JSON.stringify(report.failures.filter(a=>a[0]===key)).slice(0,500))}
}
;(async()=>{
  const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-background-networking','--no-first-run']})
  try{for (const size of [[1440,900],[320,568],[390,844],[720,360],[1024,768]]) await run(browser,...size)}
  finally{await browser.close();save()}
  if(report.failures.length)process.exitCode=1
})().catch(e=>{console.error(e);process.exitCode=1})