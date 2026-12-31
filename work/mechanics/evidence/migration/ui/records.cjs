// UI-only fixture. Real frame inputs are copied from the public JSON export.
// The 32-entry screen is synthetic layout data and never changes the solver.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const {pathToFileURL}=require('node:url'),{createHash}=require('node:crypto')
const {chromium}=require(path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'))
const sha=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const base=n=>path.join(__dirname,n)
const output=fs.mkdtempSync(base('record-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'))
console.log(output)
const out=n=>path.join(output,n)
process.env.TEMP=process.env.TMP=output
const fixture=fs.readdirSync(__dirname).filter(n=>n.startsWith('dom-')).sort().at(-1)
for(const file of ['panel.mjs','style.css'])assert.equal(sha(base(fixture+'/'+file)),sha(base('../../../studio/'+file)),'Run check.cjs first')
const pageFile=base(fixture+'/fixture.html')
const origin=base('offline-2026-12-30T16-19-43-135Z-6qAT52')
const read=f=>JSON.parse(fs.readFileSync(path.join(origin,'space-'+f+'.json')))
const ref=read('post-release')
const steps=['before-activation','activation','separation','after-key'].map(read)
const events=steps.flatMap(f=>f.changes.map(e=>({text:e.type==='activate'?'激活 虚拟弹 01':'虚拟弹状态变化',tick:f.tick,unitId:'unit-01',...(e.hit?{hit:{pair:'虚拟壳体 01 与 E1',impulse:e.hit.impulse,speed:e.hit.speed,projected:false}}:{})})))
const replay=steps.map(f=>{
  const actor=id=>f.parts.find(p=>p.id===id)
  const speed=id=>Math.hypot(...actor(id).v)
  const trial=[]
  f.stores.forEach((s,i)=>{
    const unit=ref.save.design.stores[i]
    const separated=!f.links.includes(unit.link)
    if(separated||s.releases)trial.push({...s,separated,caseSpeed:speed(unit.a),tipSpeed:speed(unit.b)})
  })
  return {tick:f.tick,max:12,min:0,playing:false,historical:true,fixture:true,relay:f.relay,trial,events,status:'回看记录',
    impulse:f.contacts.filter(c=>[c.a,c.b].includes('A1')).reduce((a,c)=>a+c.normalImpulse,0),speedMS:speed('A1'),capacity:32,stock:32-trial.length,used:trial.length,activations:trial.length}
})
const count=32
const items=Array.from({length:count},(_,i)=>({id:'unit-'+String(i+1).padStart(2,'0'),status:['ready','active','spent','interrupted'][i%4],energy:.012,spent:i%4<2?0:.00001*i,remaining:.012-(i%4<2?0:.00001*i),separated:i%4!==1,caseSpeed:i+.001,tipSpeed:.00005*(i+1)}))
const list=items.flatMap((u,i)=>Array.from({length:3},(_,n)=>({unitId:u.id,tick:i*3+n+1,text:'检查虚拟壳体与虚拟弹体之间的连接及做功记录 '+(i+1)})))
const screen={tick:96,max:96,min:0,playing:false,historical:false,fixture:true,relay:{connected:false,input:.00000000123456,magnitude:0,work:-.0421789},trial:items,
 events:list,capacity:32,stock:8,used:24,activations:24,status:'已暂停'}
const report={fixture,pageHash:sha(pageFile),actual:replay,synthetic:screen,sessions:{},errors:[]}
const keep=()=>fs.writeFileSync(out('report.json'),JSON.stringify(report,null,2))
const fmt=n=>String(Number(n.toPrecision(5)))
async function run(b,width,height){
 const key=width+'x'+height,touch=width<1000
 const s=report.sessions[key]={passed:[],images:[],actual:[],errors:[]}
 const ctx=await b.newContext({offline:true,hasTouch:touch,isMobile:touch,viewport:{width,height}})
 const p=await ctx.newPage()
 p.setDefaultTimeout(2900)
 p.on('pageerror',e=>s.errors.push(e.message))
 const hit=sel=>p.locator(sel)[touch?'tap':'click']()
 const paint=o=>p.evaluate(x=>ui.paint(x),o)
 const val=sel=>p.locator(sel).innerText()
 const check=(ok,label)=>{assert.ok(ok,label);s.passed.push(label)}
 const shot=async label=>{const f=key+'-'+label+'.png';await p.screenshot({path:out(f)});s.images.push(f)}
 const sane=async label=>{
  const stats=await p.evaluate(()=>{
    const el=id=>document.getElementById(id),d=el('dialog'),body=el('body'),r=d.getBoundingClientRect()
    const els=[...d.querySelectorAll('dd,select,dt,button,h3')]
    return {bounds:r.x>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight,
      extra:body.scrollWidth-body.clientWidth,bodyOverflow:document.documentElement.scrollWidth-innerWidth,
      bad:els.filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.innerText),text:body.innerText}
  })
  assert.deepEqual(stats.bad,[])
  check(stats.bounds&&stats.extra<=0&&stats.bodyOverflow<=0&&!/NaN|undefined|Infinity|·/.test(stats.text),label)
 }
 try{
   await p.goto(pathToFileURL(pageFile).href)
   await paint({fixture:true,tick:0,max:0,playing:false,status:'已暂停',trial:[],relay:null,stock:32,used:0,activations:0,events:[],capacity:32})
   await hit('#record')
   check((await val('#relayInfo')).includes('待测'),'首帧无读数不虚设接通')
   await shot('zero')
   const pads=[{id:'joint-A4-B7',connected:true},{id:'joint-B6-B7',connected:false},{id:'broken',connected:false,broken:true}]
   await paint({pads})
   const first='[data-pad="0"]',second='[data-pad="1"]',broken='[data-pad="2"]'
   check(await p.locator(broken).isDisabled()&&(await val(broken)).includes('接点已破裂'),'损坏端不可直接接回')
   await shot('supports');await sane('支承按钮')
   await hit(first)
   assert.deepEqual(await p.evaluate(()=>window.calls.at(-1)),['pad',{type:'detach',id:pads[0].id}])
   check(await p.locator(first).isDisabled(),'松开只请求一次')
   await hit(second)
   assert.deepEqual(await p.evaluate(()=>window.calls.at(-1)),['pad',{type:'attach',id:pads[1].id}])
   await paint({tick:1,pads,events:[{tick:1,type:'misaligned',padId:pads[1].id,text:'支承 2 未对准'}]})
   check((await val(second)).includes('两端未对准') && !(await p.locator(second).isDisabled()),'未对准可重新尝试')
   await paint({tick:0,historical:true,pads,events:[]})
   check(await p.locator(first).isDisabled()&&await p.locator(second).isDisabled()&&!(await val(second)).includes('未对准'),'历史帧不沿用后来失配，禁止修改')
   for(const f of replay){
     await paint(f)
     const a=await val('#relayInfo'),u=await p.locator('#unitInfo').count()?await val('#unitInfo'):''
     s.actual.push({tick:f.tick,a,u})
     const m=f.relay
     check([fmt(m.input)+' N s',fmt(m.magnitude)+' N',fmt(m.work)+' J','已接通'].every(text=>a.includes(text)),f.tick+' 夹具逐值')
     if(f.trial.length){
       const item=f.trial[0]
       check([fmt(item.energy)+' J',fmt(item.spent)+' J',fmt(item.remaining)+' J',fmt(item.caseSpeed)+' m/s',fmt(item.tipSpeed)+' m/s',item.separated?'已分离':'仍连接'].every(text=>u.includes(text)),f.tick+' 单元逐值')
     }else check(!u,'未激活前无后来单元数据')
     check(u.includes('触发接触')===(f.tick===4),'时点 '+f.tick+' 触发接触显隐')
     if(f.tick===4||f.tick===5)await shot('step-'+f.tick)
     await sane('回看 '+f.tick+' 版面')
   }
   const projected={...replay[1],events:replay[1].events.map(e=>e.hit?{...e,hit:{...e.hit,projected:true}}:e)}
   await paint(projected)
   const local=await val('#unitInfo')
   check(local.includes('局部法向冲量投影')&&local.includes('加权闭合速度')&&local.includes('累计支出'),'投影型输出与累计支出单独标注')
   await p.locator('#unitInfo dl').last().scrollIntoViewIfNeeded()
   await shot('projected-labels')
   await sane('投影型测量版面')
   await p.locator('#body').evaluate(b=>b.scrollTop=0)
   await paint(screen)
   check((await val('#status')).includes('夹具已断开')&&(await val('#relayInfo')).includes('-0.042179 J'),'显示断开且保留累计负功')
   check(await p.locator('#unitSelect option').count()===32,'32 条下拉项')
   for(let i=31;i>=0;i--){
     const item=items[i]
     await p.selectOption('#unitSelect',item.id)
     const unit=await val('#unitInfo')
     check([fmt(item.caseSpeed)+' m/s',fmt(item.tipSpeed)+' m/s',item.separated?'已分离':'仍连接',['未激活','释能中','释能结束','分离后停止传能'][i%4]].every(text=>unit.includes(text)),'记录 '+(i+1)+' 独立读数')
   }
   await shot('many');await sane('32 条与 96 个事件')
   await hit('#showEvents')
   await shot('jump')
   check(await p.locator('#eventList').evaluate(e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight}),'事件入口直达时间列表')
   await hit('[data-tick="62"]')
   check(await p.locator('#dialog').isHidden()&&await p.locator('#scrub').inputValue()==='62','事件回看不追加弹窗')
   await paint({...screen,tick:62,status:'回看记录',historical:true,trial:items.slice(0,25),relay:replay[1].relay})
   await hit('#record')
   check(await p.locator('#unitSelect').inputValue()==='unit-21'&&(await val('#unitInfo')).includes('20.001 m/s'),'点击事件后显示关联单元')
   check((await val('#relayInfo')).includes('已接通')&&!(await val('#status')).includes('断开'),'历史没有最新帧断开提示')
   await shot('historical');await hit('#close')
   await paint({tick:0,historical:false,fixture:false,events:[]});await hit('#record')
   check(!await p.locator('#unitInfo,#relayInfo').count(),'换款后无夹具和单元残留')
   assert.deepEqual(s.errors,[])
 }catch(e){report.errors.push([key,e.stack]);await shot('failure')}
 finally{keep();await ctx.close();console.log(key,s.passed.length,report.errors.filter(e=>e[0]===key).map(e=>e[1].slice(0,180)))}
}
;(async()=>{
 const b=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--disable-background-networking','--no-first-run']})
 try{for(const [w,h] of [[320,568],[390,844],[720,360],[1440,900]])await run(b,w,h)}finally{await b.close()}
 if(report.errors.length)process.exitCode=1
})().catch(e=>{console.error(e);process.exitCode=1})
