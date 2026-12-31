// node work/mechanics/tests/browser.cjs [dev.html] [desktop|touch|small] [layout|input|sketch|storage|controls]
// Browser events only. window.testBench is read-only instrumentation on debug builds.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {pathToFileURL} = require('node:url')
const {createHash} = require('node:crypto')
const {chromium} = require(path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'))
const evidence = path.resolve(__dirname,'../evidence/browser')
const original = path.resolve(process.argv[2] || path.resolve(__dirname,'../evidence/dev.html'))
const filters = process.argv.slice(3)
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const digest = file => hash(fs.readFileSync(file))
fs.mkdirSync(evidence,{recursive:true})
const sha = digest(original), copy = path.join(evidence,sha.slice(0,12)+'.html')
if (!fs.existsSync(copy)) fs.copyFileSync(original,copy,fs.constants.COPYFILE_EXCL)
assert.equal(digest(copy),sha)
const run = fs.mkdtempSync(path.join(evidence,new Date().toISOString().replace(/[:.]/g,'-')+'-'))
process.env.TEMP = process.env.TMP = run
const output = name => path.join(run,name)
const url = pathToFileURL(copy).href
const executablePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const report={original,sha,copy,executablePath,script:digest(__filename),sessions:{},failures:[]}
const write = () => fs.writeFileSync(output('report.json'),JSON.stringify(report,null,2))
console.log(run,sha)
function fail(scope,message) {
  const text=scope+' '+message
  console.error(text)
  report.failures.push(text)
  process.exitCode=1
  write()
}
const devices = {desktop:[1440,900],touch:[360,640],small:[320,568]}
const groups = ['layout','input','sketch','storage','controls']
const wants = (id,keys) => !filters.some(s=>keys.includes(s)) || filters.includes(id)
// The UI appends an optional on-screen inspector to the frame. Compare every
// physical field across a navigation even if the panel opens with debug off.
const physics = frame=>frame && Object.fromEntries(Object.entries(frame).filter(([k])=>k!=='debug'))
async function session(browser,label) {
  const [width,height] = devices[label], mobile = label!=='desktop'
  const data=report.sessions[label]={width,height,requests:[],warnings:[],cases:{}}
  const context=await browser.newContext({offline:true,serviceWorkers:'block',viewport:{width,height},
    deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,acceptDownloads:true})
  await context.route(/^(https?|wss?):/i,route=>route.abort('internetdisconnected'))
  const p=await context.newPage()
  const cdp=mobile ? await context.newCDPSession(p) : null
  await context.setOffline(true)
  if (cdp) {
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0})
  }
  p.setDefaultTimeout(4200)
  context.on('request',r=>{
    data.requests.push(r.url().slice(0,180))
    if (r.url()!==url && !r.url().startsWith('blob:')) fail(label,'external request '+r.url().slice(0,180))
  })
  p.on('websocket',s=>fail(label,'websocket '+s.url()))
  p.on('pageerror',e=>fail(label,e.message))
  p.on('console',e=>{
    if (e.type()==='error') fail(label,'console '+e.text().slice(0,300))
    if (e.type()==='warning' && data.warnings.length<10) data.warnings.push(e.text().slice(0,300))
  })
  const loc=s=>p.locator(s)
  const act=target=>(typeof target==='string'?loc(target):target)[mobile?'tap':'click']()
  const shot=name=>p.screenshot({path:output(label+'-'+name+'.png')})
  const frames=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))))
  const read=()=>p.evaluate(()=>{
    const $=id=>document.getElementById(id)
    const debug=window.testBench, lab=debug?.lab
    return {selected:$('partName').textContent,display:$('time').valueAsNumber,tick:+$('time').max,
      title:$('sceneTitle').textContent,time:$('now').textContent,live:$('live').textContent,
      status:$('status').textContent,pressed:[...document.querySelectorAll('#actionDock .pressed')].map(b=>b.dataset.id),
      frame:debug?.frame,tickLab:lab?.tick,log:lab?.log,design:lab?.design,inputs:lab?[...lab.pressing].map(([id,s])=>[id,[...s]]):null,
      camera:debug?.view.camera.matrixWorld.toArray(),scale:debug?.view.metrePerPixel}
  })
  const pause=async()=>{
    if ((await loc('#play').innerText()).includes('暂停')) await act('#play')
    await frames()
  }
  const at=async s=>{
    const b=await loc(s).boundingBox()
    assert.ok(b,s+' is not visible')
    return [b.x+b.width/2,b.y+b.height/2]
  }
  const xy=async(x,y)=>{
    const b=await loc('#workplane').boundingBox()
    const metre=Math.max(2.94/b.width,1.93/b.height)
    return [b.x+b.width/2+x/metre,b.y+b.height/2-y/metre]
  }
  const tap=pos=>mobile?p.touchscreen.tap(...pos):p.mouse.click(...pos)
  const touches=new Map()
  async function pointer(type,[x,y],id=1) {
    if(!mobile) {
      if(type==='end') return p.mouse.up()
      await p.mouse.move(x,y,{steps:type==='move'?3:1})
      if(type==='start') await p.mouse.down()
      return
    }
    const lifted=touches.get(id)
    if(type==='end') touches.delete(id)
    else touches.set(id,{x,y,id,radiusX:2,radiusY:2,force:1})
    await cdp.send('Input.dispatchTouchEvent',{type:{start:'touchStart',move:'touchMove',end:'touchEnd'}[type],
      touchPoints:type==='end' && touches.size ? [lifted] : [...touches.values()]})
  }
  const panel=async open=>{
    if(mobile && await loc('#panel').isVisible()!==open) await act(open?'#panelToggle':'#closePanel')
    await frames()
  }
  const boot=async()=>{
    await p.goto(url,{waitUntil:'load',timeout:16000})
    await loc('#boot').waitFor({state:'hidden',timeout:12000})
    await loc('#workplane').waitFor()
    await frames()
    data.env=await p.evaluate(()=>({protocol:location.protocol,offline:!navigator.onLine,debug:!!window.testBench,
      viewport:[innerWidth,innerHeight],touch:navigator.maxTouchPoints,title:document.title}))
    assert.ok(data.env.offline && data.env.protocol==='file:')
  }
  const choose=async(button,text)=>{
    await act(button)
    await act(loc('#modalBody .options button').filter({hasText:text}))
    await loc('#modal').waitFor({state:'hidden'})
    await frames()
  }
  const title=()=>loc('#sceneTitle').innerText()
  const fixture=async()=>{
    if (await title()!=='穿孔与支承') await choose('#picker','穿孔与支承')
    else await act('#reset')
    await act('#front')
    await frames()
    assert.equal(await title(),'穿孔与支承')
  }
  const check=async(name,fn)=>{
    const result=data.cases[name]={pass:false}
    try {
      await fn(result)
      result.pass=true
      console.log(label,name,'ok')
    } catch(e) {
      result.error=e.stack
      result.failureFrame=await read().catch(()=>null)
      await shot('failure-'+name).catch(()=>{})
      fail(label,name+' '+e.message.slice(0,260))
    } finally {
      if(mobile && touches.size) {
        await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]}).catch(()=>{})
        touches.clear()
      }
      await p.keyboard.up('Space')
      await p.mouse.up()
    }
    write()
  }
  const layout=()=>p.evaluate(()=>{
    const controls=[...document.querySelectorAll('header button, #surface button, #transport button, #speed, #time')]
      .filter(n=>n.offsetWidth && n.offsetHeight)
    const issues=[], boxes=[]
    for (const n of controls) {
      const {x,y,width:w,height:h}=n.getBoundingClientRect()
      const name=n.id||n.dataset.id||n.textContent
      const el=document.elementFromPoint(x+w/2,y+h/2)
      if (!n.contains(el) || x<-.5 || x+w>innerWidth+.5 || y<0 || y+h>innerHeight+.5)
        issues.push({name,x,y,w,h,covered:el?.id || el?.tagName})
      for (const b of boxes) if (Math.min(x+w,b.x+b.w)-Math.max(x,b.x)>1 && Math.min(y+h,b.y+b.h)-Math.max(y,b.y)>1)
        issues.push({name,overlap:b.name})
      boxes.push({name,x,y,w,h})
    }
    return {name:document.querySelector('#sceneTitle').textContent,issues,boxes,viewport:[innerWidth,innerHeight],overflow:document.body.scrollWidth-innerWidth}
  })
  try {
    if (wants('layout',groups)) await check('layout',async out=>{
      await boot()
      await shot('open')
      out.scenes=[]
      out.first=await title()
      await act('#picker')
      out.menu=await loc('#modalBody .options button span').evaluateAll(rows=>rows.map(r=>r.firstChild.textContent))
      const n=out.menu.length,start=out.menu.indexOf(out.first)
      assert.ok(start>=0)
      if(n===12)assert.equal(start,10)
      await act('#modal .modalHead button')
      for(let i=0;i<n;i++) {
        if(i) {await act('#next');await frames()}
        const boxes=await layout()
        if(boxes.viewport[0]!==width||boxes.viewport[1]!==height)boxes.issues.push({viewport:boxes.viewport,expected:[width,height]})
        out.scenes.push(boxes)
        if(boxes.issues.length || boxes.overflow>0) await shot('layout-'+i)
      }
      assert.deepEqual(out.scenes.map(s=>s.name),out.menu.slice(start).concat(out.menu.slice(0,start)))
      await act('#next');await frames()
      assert.equal(await title(),out.first)
      await act('#prev');await frames()
      assert.equal(await title(),out.scenes.at(-1).name)
      assert.equal(new Set(out.scenes.map(s=>s.name)).size,n)
      assert.ok(out.scenes.every(s=>!s.issues.length && s.overflow<=0),'overlap or out-of-window controls')
    })
    if (wants('input',groups)) await check('drag-with-drive',async out=>{
      await boot()
      await fixture()
      out.initial=await read()
      const start=await xy(-.32,.52),end=await xy(-.65,.68)
      await pointer('start',start)
      await frames()
      const pad=await at('#actionDock button:first-child')
      if(mobile) await pointer('start',pad,2)
      else await p.keyboard.down('Space')
      await pointer('move',end)
      await frames()
      await frames()
      out.together=await read()
      await shot('grab-drive')
      await pointer('end',end)
      await frames()
      out.firstReleased=await read()
      if(mobile) await pointer('end',pad,2)
      else await p.keyboard.up('Space')
      await frames()
      await pause()
      out.last=await read()
      assert.equal(out.together.selected,'左试块')
      assert.ok(out.together.pressed.length && out.firstReleased.pressed.length && !out.last.pressed.length)
      assert.ok(out.last.tick>out.initial.tick)
      if(data.env.debug) {
        const l=out.together.frame.parts.find(p=>p.id==='L')
        assert.ok(l.p[0]<-.36 && Math.hypot(...l.w)>0,'grip did not move and rotate left block')
        assert.equal(out.together.frame.hands[0].id,'L')
        assert.equal(out.firstReleased.frame.hands.length,0)
        assert.ok(out.firstReleased.inputs.some(([,keys])=>keys.length))
        assert.ok(out.last.inputs.every(([,keys])=>!keys.length))
        assert.deepEqual(out.initial.camera,out.last.camera)
        assert.equal(out.last.scale,out.initial.scale)
      }
      const [cx,cy]=await at('#time')
      await tap([cx,cy])
      await frames()
      out.history=await read()
      assert.equal(out.history.live,'返回')
      assert.ok(out.history.display<out.last.display)
      await act('#step')
      await frames()
      const next=await read()
      assert.equal(next.display,out.history.display+1)
      assert.equal(next.tick,out.last.tickLab??out.last.tick)
      await act('#live')
      await frames()
      const live=await read()
      assert.deepEqual(live.frame,out.last.frame)
      assert.equal(live.display,out.last.display)
    })
    if (wants('input',groups)) await check(mobile?'pointer-cancel':'focus-loss',async out=>{
      await boot()
      await fixture()
      await pointer('start',await xy(-.36,.48))
      await p.keyboard.down('Space')
      await frames()
      out.held=await read()
      if (mobile) {
        await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]})
        touches.clear()
        await frames()
        out.cancelled=await read()
        await p.keyboard.up('Space')
      } else {
        const focus=await context.newCDPSession(p)
        await focus.send('Emulation.setFocusEmulationEnabled',{enabled:false})
        const other=await context.newPage()
        await other.bringToFront()
        out.blur=await p.evaluate(()=>({hasFocus:document.hasFocus(),hidden:document.hidden}))
        await other.close()
        await p.bringToFront()
        await focus.detach()
        assert.ok(!out.blur.hasFocus || out.blur.hidden,'no browser focus change observed')
        await p.mouse.up()
        await p.keyboard.up('Space')
      }
      await frames()
      await pause()
      await act('#step')
      await frames()
      out.done=await read()
      if (!data.env.debug) return
      assert.equal(out.held.frame.hands.length,1)
      if (mobile) {
        assert.equal(out.cancelled.frame.hands.length,0)
        assert.equal(out.cancelled.pressed.length,1)
      }
      assert.equal(out.done.frame.hands.length,0)
      assert.equal(out.done.pressed.length,0)
      const log=out.done.log.map(row=>row.cmd)
      const off=log.filter(o=>o.type==='control' && !o.on)
      const drops=log.filter(o=>o.type==='letGo')
      out.terminationCounts=[off.length,drops.length]
      assert.deepEqual(out.terminationCounts,[1,1],'release event count')
    })
    if (wants('controls',groups)) await check('button-and-space',async out=>{
      await boot()
      if(await title()!=='双轮传动')await choose('#picker','双轮传动')
      const pad=await at('#actionDock button:first-child')
      await pointer('start',pad)
      await p.keyboard.down('Space')
      await frames()
      out.both=await read()
      await pointer('end',pad)
      await frames()
      out.keyboard=await read()
      await p.keyboard.up('Space')
      await frames()
      await pause()
      out.none=await read()
      assert.equal(out.both.pressed.length,1)
      assert.deepEqual(out.both.pressed,out.keyboard.pressed)
      assert.equal(out.none.pressed.length,0)
      if(data.env.debug) {
        assert.equal(out.both.inputs[0][1].length,2)
        assert.deepEqual(out.keyboard.inputs[0][1],['space'])
        assert.ok(out.none.inputs.every(([,keys])=>!keys.length))
        assert.ok(out.both.frame.parts.find(p=>p.id==='drive').w[2]>0)
      }
    })
    if (wants('storage',groups)) await check('save-restore',async out=>{
      await boot()
      await fixture()
      await panel(true)
      await act('#debug + span')
      await frames()
      assert.equal(await loc('#detail .six span').count(),6)
      await act('#joints button[data-link="fastener0"]')
      await frames()
      await panel(false)
      await act('#play')
      await p.waitForFunction(()=>Number(document.getElementById('time').max)>=40)
      await pause()
      out.original=await read()
      await act('#save')
      assert.match(await loc('#status').innerText(),/已保存/)
      await boot()
      await choose('#files','读取本机进度')
      out.local=await read()
      await shot('restored')
      assert.equal(out.local.selected,out.original.selected)
      assert.deepEqual(physics(out.local.frame),physics(out.original.frame))
      if (data.env.debug) assert.deepEqual(out.local.frame.links,['fastener1'])
      const pending=p.waitForEvent('download')
      await choose('#files','导出试验记录')
      const file=output(label+'-save.json')
      await (await pending).saveAs(file)
      const raw=JSON.parse(fs.readFileSync(file,'utf8'))
      assert.equal(raw.tick,out.original.tickLab??out.original.display)
      assert.ok(raw.log.some(e=>e.cmd.type==='detach' && e.cmd.id==='fastener0'))
      await act('#step')
      await frames()
      out.next=await read()
      await act('#reset')
      await frames()
      assert.equal((await read()).tick,0)
      const chooser=p.waitForEvent('filechooser')
      await choose('#files','导入文件')
      await (await chooser).setFiles(file)
      await p.waitForFunction(t=>Number(document.getElementById('time').max)===t,raw.tick)
      out.imported=await read()
      assert.deepEqual(out.imported.frame,out.local.frame)
      await act('#step')
      await frames()
      out.importNext=await read()
      assert.equal(out.importNext.tick,raw.tick+1)
      assert.deepEqual(out.importNext.frame,out.next.frame)
      assert.equal(out.local.display,out.original.display,'pause displayed stale time')
    })
    if (wants('storage',groups) && !mobile) for(const queued of [true,false]) {
      await check(queued?'saved-before-step':'saved-while-held',async out=>{
        await boot()
        await fixture()
        await loc('#speed').selectOption('0.1')
        await act('#front')
        const target=await at('#save')
        await p.keyboard.down('Space')
        if(!queued) await p.waitForFunction(()=>Number(document.getElementById('time').max)>=4)
        await p.mouse.click(...target)
        await p.keyboard.up('Space')
        out.saved=await p.evaluate(()=>JSON.parse(localStorage.getItem('mechanical-table-v1'))?.data)
        assert.ok(out.saved,'file origin did not save the record')
        out.queued=out.saved.pending?.some(o=>o.type==='control' && o.on)??false
        assert.equal(out.queued,queued,'did not reproduce intended input boundary')
        await boot()
        await choose('#files','读取本机进度')
        out.reopened=await read()
        await act('#step')
        await frames()
        out.next=await read()
        assert.equal(out.next.tick,out.saved.tick+1)
        if(data.env.debug) assert.ok(out.next.inputs.every(([,keys])=>!keys.length),'saved source activated after restore')
      })
    }
    if (wants('controls',groups)) await check('crank-buttons',async out=>{
      await boot()
      await choose('#picker','曲柄滑块')
      out.buttons=[]
      const n=await loc('#actionDock button').count()
      for(let i=0;i<n;i++) {
        const target=loc('#actionDock button').nth(i)
        const id=await target.getAttribute('data-id')
        const pos=await at('#actionDock button:nth-child('+(i+1)+')')
        await pointer('start',pos)
        await frames()
        const active=await read()
        await pointer('end',pos)
        await frames()
        const idle=await read()
        out.buttons.push({id,pos,active:active.pressed,after:idle.pressed})
        assert.deepEqual(active.pressed,[id])
        assert.deepEqual(idle.pressed,[])
      }
      await pause()
      if(mobile) {
        await panel(true)
        assert.ok(await loc('#panel').isVisible())
        await panel(false)
      }
      await shot('crank')
    })
    if(wants('sketch',groups)) await check('draw-and-hole',async out=>{
      await boot()
      await fixture()
      const vertices=[[-1.28,.22],[-.65,.22],[-.65,.68],[-1.28,.68]]
      await act('#draw')
      for(const v of vertices) await tap(await xy(...v))
      await act('#undoDot')
      assert.equal(await loc('#sketch circle').count(),3)
      await tap(await xy(...vertices[3]))
      assert.equal(await loc('#sketch circle').count(),4)
      await shot('outline')
      await act('#commit')
      await loc('select[name="support"]').selectOption('clamp')
      out.formWidth=await loc('#modal').evaluate(d=>[d.scrollWidth,d.clientWidth])
      await shot('plate-form')
      await act('#modal [type="submit"]')
      await loc('#modal').waitFor({state:'hidden'})
      await frames()
      out.plate=await read()
      assert.equal(out.plate.selected,'手绘板 1')
      const mass=async()=>Number.parseFloat(await loc('#props dd').first().textContent())
      const solidMass=await mass()
      await act('#drill')
      await tap(await xy(-.965,.45))
      await tap(await xy(-.865,.45))
      await frames()
      out.radius=await loc('#drawText').innerText()
      await shot('drill')
      await act('#commit')
      await act('#modal [type="submit"]')
      await loc('#modal').waitFor({state:'hidden'})
      await frames()
      out.drilled=await read()
      const hollowMass=await mass()
      assert.ok(hollowMass>0 && hollowMass<solidMass)
      await shot('drilled')
      await panel(true)
      await act('#revise')
      await loc('select[name="preset"]').selectOption('dense')
      await act('#modal [type="submit"]')
      await loc('#modal').waitFor({state:'hidden'})
      await frames()
      out.dense=await read()
      const denseMass=await mass()
      out.masses=[solidMass,hollowMass,denseMass]
      assert.ok(Math.abs(denseMass-hollowMass*875/270)<.005,'new density scales physical mass')
      if (data.env.debug) {
        const plate=out.drilled.design.parts.find(s=>s.id==='sketch1')
        const hole=plate.shape.holes[0]
        assert.equal(hole.length,48)
        assert.equal(plate.shape.outline.length,4)
        const r=Math.hypot(hole[0][0]-hole[24][0],hole[0][1]-hole[24][1])/2
        const lost=24*r*r*Math.sin(Math.PI/24)*plate.shape.depth*270
        const m=s=>s.frame.parts.find(p=>p.id==='sketch1').mass
        out.expectedLoss=lost
        assert.ok(Math.abs(m(out.plate)-m(out.drilled)-lost)<1e-4,'hole mass removed')
      }
      await act('#joints button[data-link="sketch1-clamp-joint"]')
      await frames()
      await panel(false)
      out.detached=await read()
      if(data.env.debug) {
        assert.ok(!out.detached.frame.links.includes('sketch1-clamp-joint'))
        assert.ok(out.detached.frame.parts.find(p=>p.id==='sketch1').v[1]<0)
      }
      await act('#save')
      await boot()
      await choose('#files','读取本机进度')
      out.restored=await read()
      assert.equal(out.restored.selected,'手绘板 1')
      assert.deepEqual(out.restored.frame,out.detached.frame)
      assert.ok(out.formWidth[0]<=out.formWidth[1]+1,'edit form overflow')
    })
    if(wants('sketch',groups)) for (const side of [1,-1]) await check('edge-on-'+(side===1?'above':'below'),async out=>{
      await boot()
      await fixture()
      await act('#top')
      await frames()
      await act('#draw')
      for(const v of [[-.7,side*.3],[-.2,side*.3],[-.2,side*.6]]) await tap(await xy(...v))
      out.status=await loc('#status').textContent()
      out.text=await loc('#drawText').textContent()
      out.disabled=await loc('#commit').isDisabled()
      out.preview=await loc('#sketch').innerHTML()
      out.state=await read()
      await shot('edge-on-'+side)
      assert.ok(out.disabled || await loc('#drawBar').isHidden() || out.state.camera?.[10]>.1,
        'parallel rays accepted by XY sketch')
    })
    if(wants('sketch',groups)) await check('invalid-outline',async out=>{
      await boot()
      await fixture()
      const start=await read()
      await act('#draw')
      for(const v of [[-1.2,.2],[-.7,.67],[-.7,.2],[-1.2,.67]]) await tap(await xy(...v))
      await act('#commit')
      await act('#modal [type="submit"]')
      out.message=await loc('#modal .error').innerText()
      await shot('invalid-outline')
      assert.ok(out.message.length>0)
      await act('#modal form [type="button"]')
      assert.equal(await loc('#sketch circle').count(),4)
      await act('#cancelDraw')
      await frames()
      const end=await read()
      assert.deepEqual(end.design,start.design)
      assert.deepEqual(end.frame,start.frame)
      assert.equal(end.display,start.display)
    })
  } finally {await context.close()}
}
async function main() {
  const browser=await chromium.launch({executablePath,headless:true,args:['--disable-background-networking','--no-first-run','--enable-unsafe-swiftshader']})
  report.version=browser.version()
  try {
    for(const label of Object.keys(devices)) if (wants(label,Object.keys(devices))) await session(browser,label)
  } finally {
    await browser.close()
    report.stable=digest(copy)===sha && digest(__filename)===report.script
    write()
    console.log('failures',report.failures.length,'stable',report.stable)
  }
}
main().catch(e=>fail('fatal',e.stack))
